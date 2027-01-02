package cn.edu.haust.campusassistant.data

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import cn.edu.haust.scraper.chargers.ChargerAppConfig
import cn.edu.haust.campusassistant.BuildConfig
import cn.edu.haust.scraper.chargers.ChargerCore
import cn.edu.haust.scraper.chargers.ChargerSiteDetailResponse
import cn.edu.haust.scraper.chargers.ChargerSiteRow
import cn.edu.haust.scraper.chargers.ChargerStationListResponse
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.IOException
import java.net.URLEncoder
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.CookieJar
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody

internal class ChargeHttpFailure(val status: Int, val code: String) : java.io.IOException("充电接口请求失败（HTTP $status）")

@Serializable
data class ChargerAnnouncement(
    val label: String = "公告",
    val title: String,
    val imageUrl: String = "",
    val linkUrl: String = "",
    val campaignId: Long? = null,
    val adSlot: Int? = null,
)

data class ChargerSnapshot(
    val rows: List<ChargerSiteRow> = emptyList(),
    val totalStations: Int = 0,
    val totalDevices: Int = 0,
    val totalPorts: Int = 0,
    val freePorts: Int = 0,
    val chargingPorts: Int = 0,
    val ageSec: Int? = null,
    val syncedAt: String? = null,
    val stale: Boolean = false,
    val localCache: Boolean = false,
    val error: String? = null,
)

@Serializable
internal data class ChargerWatchEvent(val id: Long, val title: String, val body: String)

@Serializable
private data class ChargerWatchEvents(val items: List<ChargerWatchEvent>)

@Serializable
data class ChargerWatchSubscription(
    val favKey: String, val kind: String = "station", val provider: String = "", val name: String = "",
    val stationId: String = "", val connectorId: String = "", val stationIds: List<String> = emptyList(),
    val areaId: String = "", val threshold: Int = 1,
)

@Serializable
private data class ChargerWatchSubscriptions(val items: List<ChargerWatchSubscription>)

@Serializable
private data class ChargerWatchPayload(
    val Key: String,
    val Provider: String,
    val Name: String,
    val AreaID: String,
    val StationIDs: List<String>,
    val Kind: String = "station",
    val StationID: String = "",
    val ConnectorID: String = "",
    val Threshold: Int = 1,
)

@Serializable
data class ChargeFavorite(
    val key: String,
    val provider: String,
    val name: String,
    val providerName: String = "",
    val areaId: String = "",
    val stationIds: List<String> = emptyList(),
) {
    companion object {
        fun from(row: ChargerSiteRow) = ChargeFavorite(row.key, row.provider, row.rawName, row.providerName, row.areaId, row.stationIds)
    }
}

@Serializable
private data class ChargeFavorites(val items: List<ChargeFavorite>)

data class ChargeDeviceState(val activated: Boolean, val revoked: Boolean, val userId: Long?, val expiresAt: String?)

@Singleton
class ChargerRepository internal constructor(
    private val context: Context,
    private val client: OkHttpClient,
    credentialCipher: ChargeCredentialCipher,
) {
    @Inject constructor(@ApplicationContext context: Context, client: OkHttpClient) :
        this(context, client, AndroidChargeKeyStore())

    private val prefs by lazy { context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE) }
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val authLock = Mutex()
    private val favoritesLock = Mutex()
    private val watchLock = Mutex()
    private data class EdgeStationCache(val etag: String, val raw: String)
    private val stationReadCache = java.util.concurrent.ConcurrentHashMap<String, EdgeStationCache>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val credentialStore by lazy { ChargeCredentialStore(prefs, credentialCipher) }
    private var credential: ChargeCredential? = null
    private var cooldownUntil = 0L
    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private val _snapshot = MutableStateFlow(loadCachedSnapshot())
    val snapshot: StateFlow<ChargerSnapshot> = _snapshot.asStateFlow()

    private val _favorites = MutableStateFlow(readFavorites())
    val favorites: StateFlow<Set<String>> = _favorites.asStateFlow()

    private val _appConfig = MutableStateFlow(loadCachedAppConfig())
    val appConfig: StateFlow<ChargerAppConfig?> = _appConfig.asStateFlow()

    private val _announcements = MutableStateFlow(loadCachedAnnouncements())
    val announcements: StateFlow<List<ChargerAnnouncement>> = _announcements.asStateFlow()

    fun toggleFavorite(key: String) {
        if (key.isNotBlank()) scope.launch { toggleFavoriteRemote(key) }
    }

    suspend fun refreshFavorites(): Result<List<ChargeFavorite>> = withContext(Dispatchers.IO) {
        chargeResult { favoritesLock.withLock { readRemoteFavorites() } }
    }

    suspend fun setFavorite(favorite: ChargeFavorite, enable: Boolean): Result<Set<String>> =
        withContext(Dispatchers.IO) {
            chargeResult {
                favoritesLock.withLock {
                    migrateLegacyFavorites()
                    writeFavorite(favorite, enable)
                }
            }
        }

    suspend fun toggleFavoriteRemote(key: String): Result<Set<String>> = withContext(Dispatchers.IO) {
        chargeResult {
            favoritesLock.withLock {
                val existing = readRemoteFavorites().firstOrNull { it.key == key }
                val favorite = existing ?: snapshot.value.rows.firstOrNull { it.key == key }?.let(ChargeFavorite::from)
                    ?: throw IOException("找不到收藏对应的站点")
                writeFavorite(favorite, existing == null)
            }
        }
    }

    private suspend fun fetchRemoteFavorites(): List<ChargeFavorite> =
        json.decodeFromString<ChargeFavorites>(authedGet("/favorites", poll = false)).items.filter { it.key.isNotBlank() }

    private suspend fun migrateLegacyFavorites(existing: List<ChargeFavorite>? = null): List<ChargeFavorite>? {
        if (prefs.getBoolean(KEY_FAVORITES_MIGRATED, false)) return existing
        val legacy = readFavorites()
        val remote = if (legacy.isEmpty()) existing else existing ?: fetchRemoteFavorites()
        val remoteKeys = remote.orEmpty().mapTo(hashSetOf()) { it.key }
        val missing = legacy - remoteKeys
        val rows = snapshot.value.rows.associateBy { it.key }
        for (key in missing) {
            val provider = key.substringBefore('|')
            val name = key.substringAfter('|', "").substringBeforeLast('|', "")
            val areaId = key.substringAfterLast('|', "")
            if (provider !in ChargerCore.PROVIDER_ORDER || name.isBlank() || key.length > 255) continue
            val favorite = rows[key]?.let(ChargeFavorite::from)
                ?: ChargeFavorite(key, provider, name, ChargerCore.providerLabel(provider), areaId)
            if (bodyObject(authedRequest("/favorites", method = "POST", payload = jsonBody(favorite))).flag("ok") != true)
                throw IOException("原有收藏同步失败")
        }
        val updated = if (missing.isEmpty()) remote else fetchRemoteFavorites()
        prefs.edit().putBoolean(KEY_FAVORITES_MIGRATED, true).apply()
        return updated
    }

    private suspend fun readRemoteFavorites(): List<ChargeFavorite> {
        val existing = fetchRemoteFavorites()
        val items = migrateLegacyFavorites(existing) ?: existing
        val keys = items.map { it.key }.toSet()
        _favorites.value = keys
        prefs.edit().putString(KEY_FAVORITES, json.encodeToString(keys.toList())).apply()
        return items
    }

    private suspend fun writeFavorite(favorite: ChargeFavorite, enable: Boolean): Set<String> {
        require(favorite.key.isNotBlank() && favorite.key.length <= 255)
        val raw = if (enable) {
            authedRequest("/favorites", method = "POST", payload = jsonBody(favorite))
        } else {
            authedRequest("/favorites?key=${encode(favorite.key)}", method = "DELETE")
        }
        if (bodyObject(raw).flag("ok") != true) throw IOException("收藏更新失败")
        val keys = readRemoteFavorites().map { it.key }.toSet()
        if ((favorite.key in keys) != enable) throw IOException("服务端尚未确认收藏状态")
        return keys
    }

    fun recomputeDistances(lat: Double?, lng: Double?): ChargerSnapshot {
        while (true) {
            val previous = _snapshot.value
            val next = previous.copy(rows = ChargerCore.withDistances(previous.rows, lat, lng))
            if (_snapshot.compareAndSet(previous, next)) return next
        }
    }

    suspend fun fetchStations(
        userLat: Double? = null,
        userLng: Double? = null,
        poll: Boolean = false,
    ): ChargerSnapshot = withContext(Dispatchers.IO) {
        if (prefs.getBoolean(KEY_REVOKED, false)) {
            return@withContext _snapshot.value.copy(localCache = true, error = "设备授权已被吊销")
        }
        try {
            val raw = fetchDistributedStationsRaw(poll = poll) ?: run {
                val path = if (poll) "/stations?slim=1&poll=1" else "/stations?slim=1"
                authedGet(path, poll = poll)
            }
            val parsed = ChargerCore.parseStationListJson(raw)
                ?: throw IOException("充电站数据格式异常")
            val snap = toSnapshot(parsed, userLat, userLng, localCache = false)
            _snapshot.value = snap
            if (!poll) scope.launch { refreshFavorites() }
            prefs.edit().putString(KEY_LAST_STATIONS_JSON, raw).apply()
            snap
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            val fallback = _snapshot.value.copy(
                localCache = true,
                error = e.message ?: "充电桩刷新失败，当前显示本地缓存",
            )
            _snapshot.value = fallback
            fallback
        }
    }

    suspend fun fetchSiteDetail(rawName: String, provider: String): Result<ChargerSiteDetailResponse> =
        withContext(Dispatchers.IO) {
            if (prefs.getBoolean(KEY_REVOKED, false)) {
                return@withContext Result.failure(IOException("设备授权已被吊销"))
            }
            chargeResult {
                val encName = URLEncoder.encode(rawName, "UTF-8")
                val encProv = URLEncoder.encode(provider, "UTF-8")
                val raw = authedGet("/site?name=$encName&provider=$encProv", poll = false)
                ChargerCore.parseSiteDetailJson(raw) ?: throw IOException("站点详情解析失败")
            }
        }

    suspend fun fetchAppConfig(): Result<ChargerAppConfig> = withContext(Dispatchers.IO) {
        chargeResult {
            val raw = authedGet("/app/config", poll = false)
            val config = ChargerCore.parseAppConfig(raw) ?: throw IOException("运营配置格式异常")
            _appConfig.value = config
            _announcements.value = config.announcements.map {
                ChargerAnnouncement(if (it.label == "ad") "广告" else "公告", it.title, it.imageUrl, it.linkUrl, it.campaignId, it.adSlot)
            }.take(8)
            prefs.edit().putString(KEY_APP_CONFIG, json.encodeToString(config))
                .putString(KEY_LAST_ANNOUNCEMENTS, json.encodeToString(_announcements.value)).apply()
            config
        }
    }

    suspend fun fetchAnnouncements(): List<ChargerAnnouncement> {
        fetchAppConfig()
        return _announcements.value
    }

    private suspend fun fetchDistributedStationsRaw(poll: Boolean): String? {
        return chargeResult {
            val routeRaw = authedRequest("/station-read/route?slim=1", poll = poll, timeoutMs = 3000)
            val obj = bodyObject(routeRaw)
            val url = obj.text("url").orEmpty().trim()
            val ticket = obj.text("ticket").orEmpty().trim()
            if (url !in STATION_READ_URLS || ticket.isBlank() || ticket.length > 640) return null
            val edgeHttp = client.newBuilder()
                .cookieJar(CookieJar.NO_COOKIES)
                .followRedirects(false)
                .followSslRedirects(false)
                .connectTimeout(3500, TimeUnit.MILLISECONDS)
                .readTimeout(4000, TimeUnit.MILLISECONDS)
                .build()
            val cached = stationReadCache[url]
            val req = Request.Builder()
                .url(url)
                .header("Accept", "application/json")
                .header("X-Station-Read-Grant", ticket)
                .apply { cached?.let { header("If-None-Match", it.etag) } }
                .get()
                .build()
            edgeHttp.newCall(req).execute().use { resp ->
                val body = when (resp.code) {
                    200 -> resp.body?.string().orEmpty()
                    304 -> cached?.raw ?: return null
                    else -> return null
                }
                if (credentialStore.revoked) return null
                val age = resp.header("X-Data-Age")?.toIntOrNull()?.takeIf { it >= 0 }
                val parsed = ChargerCore.parseStationListJson(body) ?: return null
                val ageSec = age ?: parsed.ageSec ?: return null
                if (ageSec !in 0 until STATION_READ_MAX_AGE_SEC || resp.code == 304 && age == null) return null
                if (resp.code == 200) {
                    val etag = resp.header("ETag")
                    if (etag.isNullOrBlank()) stationReadCache.remove(url)
                    else stationReadCache[url] = EdgeStationCache(etag, body)
                }
                if (age != null && age != parsed.ageSec) {
                    JsonObject(bodyObject(body) + ("ageSec" to JsonPrimitive(age))).toString()
                } else body
            }
        }.getOrNull()
    }

    private fun loadCachedAppConfig(): ChargerAppConfig? = runCatching {
        prefs.getString(KEY_APP_CONFIG, null)?.let { json.decodeFromString<ChargerAppConfig>(it) }
    }.getOrNull()

    private fun loadCachedAnnouncements(): List<ChargerAnnouncement> = runCatching {
        prefs.getString(KEY_LAST_ANNOUNCEMENTS, null)?.let {
            json.decodeFromString<List<ChargerAnnouncement>>(it)
        }
    }.getOrNull().orEmpty()

    suspend fun refreshWatchSubscriptions(): Result<List<ChargerWatchSubscription>> = withContext(Dispatchers.IO) {
        chargeResult { readWatchSubscriptions() }
    }

    internal suspend fun watchedStationKeys(): Result<Set<String>> = withContext(Dispatchers.IO) {
        chargeResult { readWatchKeys() }
    }

    suspend fun setStationWatch(row: ChargerSiteRow, enable: Boolean): Result<Set<String>> =
        setWatch(row, enable)

    suspend fun setPortWatch(
        row: ChargerSiteRow, stationId: String, connectorId: String, enable: Boolean,
    ): Result<Set<String>> = setWatch(row, enable, stationId, connectorId)

    private suspend fun setWatch(
        row: ChargerSiteRow, enable: Boolean, stationId: String? = null, connectorId: String? = null,
    ): Result<Set<String>> = withContext(Dispatchers.IO) {
        chargeResult {
            watchLock.withLock {
                val key = if (stationId == null) row.key else {
                    require(stationId in row.stationIds && !connectorId.isNullOrBlank())
                    ChargerCore.notifyPortKeyOf(row.provider, stationId, connectorId)
                }
                require(key.isNotBlank() && key.length <= 255)
                val kind = if (stationId == null) "station" else "port"
                val payload = ChargerWatchPayload(
                    key, row.provider, row.rawName, row.areaId, row.stationIds, kind, stationId.orEmpty(), connectorId.orEmpty(),
                )
                val raw = if (enable) {
                    authedRequest(WATCH_PATH, method = "POST", payload = jsonBody(payload))
                } else {
                    authedRequest("$WATCH_PATH?key=${encode(key)}", method = "DELETE")
                }
                val result = bodyObject(raw)
                if (enable && result["item"] !is JsonObject || !enable && result.flag("ok") != true) {
                    throw IOException("空闲提醒更新失败")
                }
                val keys = readWatchKeys()
                if ((key in keys) != enable) throw IOException("服务端尚未确认提醒状态")
                keys
            }
        }
    }

    internal suspend fun pendingWatchEvents(): List<ChargerWatchEvent> = withContext(Dispatchers.IO) {
        json.decodeFromString<ChargerWatchEvents>(authedGet("/notify/pending", poll = false)).items
            .filter { it.id > 0 && it.title.isNotBlank() }
    }

    internal suspend fun acknowledgeWatchEvents(ids: List<Long>) = withContext(Dispatchers.IO) {
        if (ids.isNotEmpty()) {
            val payload = json.encodeToString(mapOf("ids" to ids.take(100))).toRequestBody(jsonMedia)
            authedRequest("/notify/pending/ack", method = "POST", payload = payload)
        }
    }

    private suspend fun readWatchSubscriptions(): List<ChargerWatchSubscription> =
        json.decodeFromString<ChargerWatchSubscriptions>(authedGet(WATCH_PATH, poll = false)).items
            .filter { it.favKey.isNotBlank() }

    private suspend fun readWatchKeys(): Set<String> = readWatchSubscriptions().map { it.favKey }.toSet()

    private suspend fun authedGet(path: String, poll: Boolean): String = authedRequest(path, poll = poll)

    private suspend fun authedRequest(
        path: String,
        poll: Boolean = false,
        method: String = "GET",
        payload: RequestBody? = null,
        timeoutMs: Long? = null,
    ): String = authLock.withLock {
        checkCredentialState()
        val current = loadCredentialLocked() ?: registerDeviceLocked()
        try {
            request(path, method, payload, current, poll, timeoutMs)
        } catch (error: ChargeHttpFailure) {
            if (error.status != 401 || error.code !in REAUTH_CODES) throw error
            stationReadCache.clear()
            val replacement = registerDeviceLocked()
            request(path, method, payload, replacement, poll, timeoutMs)
        }
    }

    suspend fun deviceState(): Result<ChargeDeviceState> = withContext(Dispatchers.IO) {
        chargeResult {
            authLock.withLock {
                val current = if (credentialStore.revoked) null else loadCredentialLocked()
                ChargeDeviceState(current != null, credentialStore.revoked, current?.userId, current?.expiresAt)
            }
        }
    }

    suspend fun rotateDeviceToken(): Result<ChargeDeviceState> = withContext(Dispatchers.IO) {
        chargeResult {
            authLock.withLock {
                checkCredentialState()
                val current = loadCredentialLocked() ?: throw IOException("设备尚未激活")
                val raw = request("/devices/refresh", "POST", "{}".toRequestBody(jsonMedia), current)
                val next = saveResponseCredential(current.uid, raw, current)
                stationReadCache.clear()
                ChargeDeviceState(true, false, next.userId, next.expiresAt)
            }
        }
    }

    suspend fun revokeDevice(): Result<Unit> = withContext(Dispatchers.IO) {
        chargeResult {
            authLock.withLock {
                if (credentialStore.revoked) return@withLock
                val current = loadCredentialLocked() ?: throw IOException("设备尚未激活")
                val raw = request("/devices/current", "DELETE", null, current)
                if (raw.isNotBlank() && bodyObject(raw).flag("ok") == false) throw IOException("设备注销失败")
                markRevoked()
            }
        }
    }

    private fun checkCredentialState() {
        if (credentialStore.revoked) throw ChargeHttpFailure(401, "DEVICE_REVOKED")
        if (android.os.SystemClock.elapsedRealtime() < cooldownUntil) throw IOException("充电接口请求过于频繁，请稍后重试")
    }

    private fun loadCredentialLocked(): ChargeCredential? =
        credential ?: credentialStore.load()?.also { credential = it }

    private fun markRevoked() {
        credentialStore.revoke()
        credential = null
        stationReadCache.clear()
        _favorites.value = emptySet()
    }

    private fun request(
        path: String, method: String, payload: RequestBody?, sent: ChargeCredential?, poll: Boolean = false, timeoutMs: Long? = null,
    ): String {
        checkCredentialState()
        val req = Request.Builder()
            .url("${ChargerCore.API_BASE}$path")
            .header("Accept", "application/json")
            .header("User-Agent", CLIENT_UA)
            .header("X-Client-Source", "kexiaomiao-android")
            .method(method, payload)
            .apply {
                if (poll) header("X-Poll", "1")
                if (sent != null) header("Authorization", "Bearer ${sent.token}")
            }
            .build()
        val call = http.newCall(req)
        if (timeoutMs != null) call.timeout().timeout(timeoutMs, TimeUnit.MILLISECONDS)
        call.execute().use { resp ->
            val body = resp.body?.string().orEmpty()
            if (resp.isSuccessful) return body
            val code = runCatching { bodyObject(body).text("code") }.getOrNull().orEmpty()
            if (resp.code in setOf(401, 403) && code == "DEVICE_REVOKED") markRevoked()
            if (resp.code == 429) {
                val seconds = resp.header("Retry-After")?.toLongOrNull()?.takeIf { it > 0 } ?: 60
                cooldownUntil = android.os.SystemClock.elapsedRealtime() + seconds.coerceAtMost(86_400) * 1000
            }
            throw ChargeHttpFailure(resp.code, code)
        }
    }

    private fun registerDeviceLocked(): ChargeCredential {
        val uid = UUID.randomUUID().toString()
        val payload = jsonBody(mapOf(
            "deviceUid" to uid, "platform" to "android", "deviceModel" to "Android", "appVersion" to BuildConfig.VERSION_NAME,
        ))
        return saveResponseCredential(uid, request("/devices/register", "POST", payload, null))
    }

    private fun saveResponseCredential(uid: String, body: String, previous: ChargeCredential? = null): ChargeCredential {
        val obj = bodyObject(body)
        val token = obj.text("deviceToken")?.takeIf(String::isNotBlank) ?: throw IOException("充电设备凭证无效")
        val next = ChargeCredential(uid, token, (obj["userId"] as? JsonPrimitive)?.longOrNull ?: previous?.userId,
            obj.text("expiresAt") ?: previous?.expiresAt)
        credentialStore.save(next)
        credential = next
        return next
    }

    private inline fun <reified T> jsonBody(data: T) = json.encodeToString(data).toRequestBody(jsonMedia)
    private fun bodyObject(raw: String) = json.parseToJsonElement(raw) as? JsonObject ?: throw IOException("充电接口返回格式异常")
    private fun JsonObject.text(key: String) = (get(key) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
    private fun JsonObject.flag(key: String) = (get(key) as? JsonPrimitive)?.booleanOrNull
    private fun encode(value: String) = URLEncoder.encode(value, "UTF-8")

    private fun toSnapshot(
        parsed: ChargerStationListResponse,
        userLat: Double?,
        userLng: Double?,
        localCache: Boolean,
    ): ChargerSnapshot {
        val rows = ChargerCore.groupStations(parsed.items, userLat, userLng)
        return ChargerSnapshot(
            rows = rows,
            totalStations = rows.size,
            totalDevices = parsed.items.size,
            totalPorts = if (parsed.totalPorts > 0) parsed.totalPorts else rows.sumOf { it.totalPorts },
            freePorts = if (parsed.freePorts > 0 || rows.isEmpty()) parsed.freePorts else rows.sumOf { it.freePorts },
            chargingPorts = if (parsed.chargingPorts > 0 || rows.isEmpty()) parsed.chargingPorts else rows.sumOf { it.chargingPorts },
            ageSec = parsed.ageSec,
            syncedAt = parsed.syncedAt ?: parsed.cachedAt,
            stale = parsed.stale,
            localCache = localCache,
        )
    }

    private fun loadCachedSnapshot(): ChargerSnapshot {
        val raw = prefs.getString(KEY_LAST_STATIONS_JSON, null) ?: return ChargerSnapshot()
        val parsed = ChargerCore.parseStationListJson(raw) ?: return ChargerSnapshot()
        return toSnapshot(parsed, null, null, localCache = true)
    }

    private fun readFavorites(): Set<String> = runCatching {
        prefs.getString(KEY_FAVORITES, null)?.let { json.decodeFromString<List<String>>(it).toSet() }
    }.getOrNull().orEmpty()

    private val http by lazy {
        client.newBuilder()
            .cookieJar(CookieJar.NO_COOKIES)
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .connectTimeout(12, TimeUnit.SECONDS)
            .readTimeout(18, TimeUnit.SECONDS)
            .build()
    }

    companion object {
        const val PREFS_NAME = "kexiaomiao_charge_device"
        const val KEY_REVOKED = "device_revoked"
        const val KEY_LAST_STATIONS_JSON = "last_stations_json"
        const val KEY_APP_CONFIG = "app_config_json"
        val REAUTH_CODES = setOf("DEVICE_TOKEN_REQUIRED", "DEVICE_INVALID")
        const val KEY_LAST_ANNOUNCEMENTS = "last_announcements_json"
        const val KEY_FAVORITES_MIGRATED = "charge_favorites_migrated"
        const val KEY_FAVORITES = "charge_favorites"
        const val WATCH_PATH = "/notify/subscriptions"
        const val STATION_READ_MAX_AGE_SEC = 300
        val STATION_READ_URLS = setOf(
            "https://charge-read-1160.qianze.top/v1/stations",
            "https://charge-read-1101.qianze.top/v1/stations",
            "https://charge-read-1307.qianze.top/v1/stations",
            "https://charge-read-9028.qianze.top/v1/stations",
        )
        val CLIENT_UA = "KeXiaoMiao/${BuildConfig.VERSION_NAME} (Android)"

        internal fun isStoredDeviceRevoked(context: Context): Boolean {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            return prefs.getBoolean(KEY_REVOKED, false)
        }

        internal fun readStoredDeviceToken(context: Context): String? = runCatching {
            val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val store = ChargeCredentialStore(prefs, AndroidChargeKeyStore())
            if (store.revoked) null else store.load()?.token?.takeIf(String::isNotBlank)
        }.getOrNull()

        internal fun markStoredDeviceRevoked(context: Context) {
            runCatching {
                val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                ChargeCredentialStore(prefs, AndroidChargeKeyStore()).revoke()
            }
        }
    }
}

private inline fun <T> chargeResult(block: () -> T): Result<T> = try {
    Result.success(block())
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    Result.failure(e)
}

@Serializable
internal data class ChargeCredential(val uid: String, val token: String, val userId: Long? = null, val expiresAt: String? = null) {
    override fun toString(): String = "ChargeCredential(redacted)"
}

internal data class EncryptedChargeCredential(val iv: String, val ciphertext: String)

internal interface ChargeCredentialCipher {
    fun encrypt(plaintext: String): EncryptedChargeCredential
    fun decrypt(blob: EncryptedChargeCredential): String
}

internal class ChargeCredentialStore(private val prefs: SharedPreferences, private val cipher: ChargeCredentialCipher) {
    val revoked: Boolean get() = prefs.getBoolean("device_revoked", false)

    fun load(): ChargeCredential? {
        if (revoked) return null
        val iv = prefs.getString("device_iv", null)
        val ciphertext = prefs.getString("device_ciphertext", null)
        if (iv != null && ciphertext != null) {
            // A restored backup can contain a blob whose AndroidKeyStore key stayed on another phone.
            return try {
                Json.decodeFromString<ChargeCredential>(cipher.decrypt(EncryptedChargeCredential(iv, ciphertext)))
            } catch (_: Exception) {
                null
            }
        }
        val token = prefs.getString("device_token", null)?.takeIf(String::isNotBlank) ?: return null
        val uid = prefs.getString("device_uid", null)?.takeIf(String::isNotBlank) ?: UUID.randomUUID().toString()
        return ChargeCredential(uid, token).also(::save)
    }

    fun save(credential: ChargeCredential) {
        check(!revoked)
        val blob = cipher.encrypt(Json.encodeToString(credential))
        if (!prefs.edit().putString("device_iv", blob.iv).putString("device_ciphertext", blob.ciphertext)
                .remove("device_token").remove("device_uid").commit()) {
            throw IOException("充电设备凭证保存失败")
        }
    }

    fun revoke() {
        if (!prefs.edit().putBoolean("device_revoked", true).remove("device_iv").remove("device_ciphertext")
                .remove("device_token").remove("device_uid").remove("charge_favorites").commit()) {
            throw IOException("充电设备注销状态保存失败")
        }
    }
}

private class AndroidChargeKeyStore : ChargeCredentialCipher {
    private val keyStore get() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    override fun encrypt(plaintext: String): EncryptedChargeCredential {
        val store = keyStore
        val key = store.getKey(ALIAS, null) as? SecretKey ?: KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore",
        ).run {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
            generateKey()
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key) }
        return EncryptedChargeCredential(Base64.encodeToString(cipher.iv, Base64.NO_WRAP),
            Base64.encodeToString(cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP))
    }

    override fun decrypt(blob: EncryptedChargeCredential): String {
        val key = keyStore.getKey(ALIAS, null) as? SecretKey ?: throw IOException("充电设备密钥缺失")
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, Base64.decode(blob.iv, Base64.NO_WRAP)))
        }
        return cipher.doFinal(Base64.decode(blob.ciphertext, Base64.NO_WRAP)).toString(Charsets.UTF_8)
    }

    private companion object {
        const val ALIAS = "haust.charge-device.v1"
    }
}
