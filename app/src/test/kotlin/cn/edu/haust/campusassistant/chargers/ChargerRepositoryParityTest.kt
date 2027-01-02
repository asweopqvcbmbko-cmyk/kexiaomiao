package cn.edu.haust.campusassistant.chargers

import android.app.Application
import android.content.Context
import cn.edu.haust.campusassistant.data.*
import cn.edu.haust.scraper.chargers.ChargerCore
import cn.edu.haust.scraper.chargers.ChargerStationItem
import java.util.UUID
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class ChargerRepositoryParityTest {
    private val context get() = RuntimeEnvironment.getApplication()
    private val prefs get() = context.getSharedPreferences("kexiaomiao_charge_device", Context.MODE_PRIVATE)

    private class FixtureCipher : ChargeCredentialCipher {
        private val byId = mutableMapOf<String, String>()
        override fun encrypt(plaintext: String): EncryptedChargeCredential {
            val id = UUID.randomUUID().toString()
            byId[id] = plaintext
            return EncryptedChargeCredential("fixture-iv", id)
        }
        override fun decrypt(blob: EncryptedChargeCredential): String = byId.getValue(blob.ciphertext)
    }

    private fun client(handle: (Request, String) -> Pair<Int, String>) = OkHttpClient.Builder().addInterceptor { chain ->
        val req = chain.request()
        val body = Buffer().apply { req.body?.writeTo(this) }.readUtf8()
        val (status, result) = handle(req, body)
        Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(status).message("Fixture")
            .body(result.toResponseBody("application/json".toMediaType())).build()
    }.build()

    @Test
    fun migratesOlderCredentialOnlyAfterEncryptedWriteAndPersistsRevocation() {
        val cipher = FixtureCipher()
        prefs.edit().putString("device_uid", "fixture-id").putString("device_token", "fixture-token").commit()
        val failedCipher = object : ChargeCredentialCipher {
            override fun encrypt(plaintext: String): EncryptedChargeCredential = error("Fixture encryption failure")
            override fun decrypt(blob: EncryptedChargeCredential): String = error("Unexpected fixture decrypt")
        }
        assertThrows(IllegalStateException::class.java) { ChargeCredentialStore(prefs, failedCipher).load() }
        assertTrue(prefs.contains("device_token"))
        val store = ChargeCredentialStore(prefs, cipher)
        val credential = store.load()!!
        assertEquals("fixture-id", credential.uid)
        assertFalse(prefs.contains("device_token"))
        assertFalse(prefs.all.values.contains(credential.token))
        assertFalse(credential.toString().contains(credential.token))
        assertEquals(credential, ChargeCredentialStore(prefs, cipher).load())
        store.revoke()
        assertTrue(ChargeCredentialStore(prefs, cipher).revoked)
        assertNull(store.load())
        assertFalse(prefs.contains("device_ciphertext"))
    }

    @Test
    fun favoritesAndNotificationsWorkWithoutUsageTrackingAfterUpgrade() = runBlocking {
        context.getSharedPreferences("haust_anonymous_dau_v1", Context.MODE_PRIVATE)
            .edit().putBoolean("dau_enabled", true).commit()
        prefs.edit().putString("anonymous_charge_visitor", "kxm-000000000000000000000000").commit()
        val row = ChargerCore.groupStations(listOf(ChargerStationItem(provider = "zzsx", name = "示例楼", stationId = "device"))).single()
        val fav = ChargeFavorite.from(row)
        val portKey = ChargerCore.notifyPortKeyOf(row.provider, "device", "00")
        val calls = mutableListOf<String>()
        var storedFavorite = false
        var subscribed = false
        var token = "fixture-token"
        val repo = ChargerRepository(context, client { request, body ->
            val action = request.method + " " + request.url.encodedPath.removePrefix("/api/v1")
            calls += action
            assertEquals("charge.qianze.top", request.url.host)
            assertNull(request.header("Cookie"))
            assertNull(request.header("X-Visitor"))
            assertFalse(body.contains("kxm-000000000000000000000000"))
            if (action == "POST /devices/register") assertTrue(body.contains("\"deviceModel\":\"Android\""))
            if (action != "POST /devices/register") assertEquals("Bearer $token", request.header("Authorization"))
            when (action) {
                "POST /devices/register" -> 200 to """{"deviceToken":"fixture-token","userId":71}"""
                "POST /devices/refresh" -> {
                    token = "fixture-token-next"
                    200 to """{"deviceToken":"fixture-token-next","expiresAt":"2030-01-01T00:00:00Z"}"""
                }
                "GET /favorites" -> 200 to """{"items":${if (storedFavorite) "[" + Json.encodeToString(ChargeFavorite.serializer(), fav) + "]" else "[]"}}"""
                "POST /favorites" -> {
                    assertEquals(fav, Json.decodeFromString<ChargeFavorite>(body))
                    storedFavorite = true
                    200 to """{"ok":true}"""
                }
                "DELETE /favorites" -> {
                    assertEquals(fav.key, request.url.queryParameter("key"))
                    storedFavorite = false
                    200 to """{"ok":true}"""
                }
                "POST /notify/subscriptions" -> {
                    assertTrue(body.contains(""""Kind":"port""""))
                    assertTrue(body.contains(""""StationID":"device""""))
                    assertTrue(body.contains(""""ConnectorID":"00""""))
                    subscribed = true
                    200 to """{"item":{"favKey":"$portKey"}}"""
                }
                "GET /notify/subscriptions" -> 200 to """{"items":${if (subscribed) """[{"favKey":"$portKey"}]""" else "[]"}}"""
                "GET /app/config" -> 200 to """{"carousel":{"enabled":true,"items":[{"title":"示例广告","label":"ad","link":"https://example.test/","campaignId":8,"adSlot":2}]}}"""
                "DELETE /devices/current" -> 200 to """{"ok":true}"""
                else -> error(action)
            }
        }, FixtureCipher())

        assertEquals(setOf(fav.key), repo.setFavorite(fav, true).getOrThrow())
        assertEquals(emptySet<String>(), repo.setFavorite(fav, false).getOrThrow())
        assertEquals(setOf(portKey), repo.setPortWatch(row, "device", "00", true).getOrThrow())
        assertEquals(8L, repo.fetchAppConfig().getOrThrow().announcements.single().campaignId)
        assertEquals("广告", repo.announcements.value.single().label)
        val rotated = repo.rotateDeviceToken().getOrThrow()
        assertEquals(71L, rotated.userId)
        assertEquals("2030-01-01T00:00:00Z", rotated.expiresAt)
        assertTrue(repo.revokeDevice().isSuccess)
        assertTrue(repo.deviceState().getOrThrow().revoked)
        assertTrue(repo.refreshFavorites().isFailure)
        assertEquals(1, calls.count { it == "POST /devices/register" })
        assertFalse(calls.any { it == "POST /events" || it == "POST /ads/visits" })
    }

    @Test
    fun syncsExistingLocalFavoritesExactlyOnceBeforeUsingServerState() = runBlocking {
        val key = "zzsx|示例楼|A"
        prefs.edit().putString("charge_favorites", Json.encodeToString(listOf(key))).commit()
        var migrated: ChargeFavorite? = null
        var count = 0
        val repo = ChargerRepository(context, client { req, body ->
            when (req.method + " " + req.url.encodedPath) {
                "POST /api/v1/devices/register" -> 200 to """{"deviceToken":"fixture-token"}"""
                "GET /api/v1/favorites" -> 200 to """{"items":${Json.encodeToString(listOfNotNull(migrated))}}"""
                "POST /api/v1/favorites" -> {
                    count++
                    migrated = Json.decodeFromString<ChargeFavorite>(body)
                    200 to """{"ok":true}"""
                }
                else -> error("Unexpected fixture route")
            }
        }, FixtureCipher())
        assertEquals(setOf(key), repo.favorites.value)
        assertEquals(key, repo.refreshFavorites().getOrThrow().single().key)
        assertEquals(key, repo.refreshFavorites().getOrThrow().single().key)
        assertEquals(1, count)
    }

    @Test
    fun stationReadEdgeReceivesOnlyItsGrantAndKeepsSlimPolling() = runBlocking {
        val edge = "https://charge-read-1160.qianze.top/v1/stations"
        val repo = ChargerRepository(context, client { request, _ ->
            when (request.url.encodedPath) {
                "/api/v1/devices/register" -> 200 to """{"deviceToken":"fixture-token"}"""
                "/api/v1/station-read/route" -> {
                    assertEquals("1", request.url.queryParameter("slim"))
                    assertEquals("1", request.header("X-Poll"))
                    200 to """{"url":"$edge","ticket":"fixture-grant"}"""
                }
                "/v1/stations" -> {
                    assertEquals(edge, request.url.toString())
                    assertEquals("fixture-grant", request.header("X-Station-Read-Grant"))
                    assertNull(request.header("Authorization"))
                    assertNull(request.header("X-Visitor"))
                    200 to """{"ageSec":4,"items":[{"provider":"zzsx","stationId":"1","name":"示例站点","lat":34.6,"lng":112.4}]}"""
                }
                else -> error(request.url.encodedPath)
            }
        }, FixtureCipher())
        val (wgsLat, wgsLng) = ChargerCore.gcj02ToWgs84(34.6, 112.4)!!
        val snap = repo.fetchStations(wgsLat, wgsLng, poll = true)
        assertFalse(snap.localCache)
        assertEquals(4, snap.ageSec)
        assertEquals(0, snap.rows.single().distanceMeters)
        val rawShift = repo.recomputeDistances(34.6, 112.4).rows.single().distanceMeters!!
        assertTrue("Expected GCJ-02 offset when user is at raw WGS-84, got $rawShift", rawShift in 450..650)
        assertEquals(0, repo.recomputeDistances(wgsLat, wgsLng).rows.single().distanceMeters)
    }

    @Test
    fun matchesOriginalOccupancyElapsedAndZoneCopy() {
        val fullRow = ChargerCore.groupStations(
            listOf(ChargerStationItem(provider = "isfdz", stationId = "s1", name = "河科大小北门大功率1", totalPorts = 16, freePorts = 0, chargingPorts = 16, maxElapsedMinutes = 510.0)),
        ).single()
        assertEquals("最久已充 8 小时 30 分钟 · 预计最多再 3 小时 30 分钟", ChargerCore.occupancyHint(fullRow))
        assertEquals("已满 · 无空闲口", ChargerCore.fullStationHint(null))
        assertEquals("有插口刚起充 · 预计最多再 12 小时", ChargerCore.fullStationHint(0))
        assertEquals("已充 7 小时 · 预计最多充 12 小时", ChargerCore.elapsedLabel(420))
        assertEquals("已充 13 小时（已超过 12 小时）", ChargerCore.elapsedLabel(780))
        assertEquals("180 m", ChargerCore.shortDistanceLabel(180))
        assertEquals("1.2 km", ChargerCore.shortDistanceLabel(1200))
        assertEquals("—", ChargerCore.shortDistanceLabel(null))
        assertEquals("北侧区", ChargerCore.zoneDetailLabel("north"))
        assertEquals("南侧区", ChargerCore.zoneDetailLabel("south"))
    }
}
