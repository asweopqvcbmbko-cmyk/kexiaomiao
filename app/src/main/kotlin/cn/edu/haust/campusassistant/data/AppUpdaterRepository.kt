package cn.edu.haust.campusassistant.data

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.FileProvider
import cn.edu.haust.campusassistant.BuildConfig
import cn.edu.haust.scraper.updater.UpdateManifest
import cn.edu.haust.scraper.updater.UpdateManifestParser
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.CookieJar
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.ResponseBody
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.coroutineContext
import kotlin.math.roundToInt

sealed interface UpdateCheckResult {
    data class Available(
        val manifest: UpdateManifest,
        val stable: UpdateManifest?,
        val isBeta: Boolean,
    ) : UpdateCheckResult
    data class UpToDate(val stable: UpdateManifest?) : UpdateCheckResult
    data class Failure(val detail: String) : UpdateCheckResult
}

@Singleton
class AppUpdaterRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    client: OkHttpClient,
) {
    private val updateClient = client.newBuilder().cookieJar(CookieJar.NO_COOKIES)
        .followRedirects(false).retryOnConnectionFailure(false).build()
    private val manifestClient = updateClient.newBuilder()
        .connectTimeout(10, TimeUnit.SECONDS).readTimeout(12, TimeUnit.SECONDS).build()
    private val downloadClient = updateClient.newBuilder()
        .connectTimeout(12, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()
    private val downloadMutex = Mutex()
    private val inFlightMutex = Mutex()
    private val preloadScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var inFlightKey: String? = null
    private var inFlightDownload: Deferred<Result<File>>? = null
    private val inFlightProgress = MutableStateFlow<Int?>(null)
    private val updatesDir get() = File(context.cacheDir, "updates")
    private val promptPrefs get() = context.applicationContext.getSharedPreferences("kxm_updater_prompt", Context.MODE_PRIVATE)

    fun readIgnoredVersionCode(): Int = promptPrefs.getInt("ignored_version_code", -1)

    fun setIgnoredVersionCode(versionCode: Int) {
        promptPrefs.edit().putInt("ignored_version_code", versionCode).apply()
    }

    internal fun cachedApkFile(versionCode: Int): File = File(updatesDir, "kexiaomiao-$versionCode.apk")

    /**
     * 仅在已连入非计费 Wi-Fi 时允许后台静默预下载，避免消耗蜂窝流量或手机热点流量。
     */
    fun isUnmeteredWifi(): Boolean = runCatching {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
        if (cm.isActiveNetworkMetered) return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            val network = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(network) ?: return false
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
        } else {
            @Suppress("DEPRECATION")
            val info = cm.activeNetworkInfo ?: return false
            @Suppress("DEPRECATION")
            info.isConnected && info.type == ConnectivityManager.TYPE_WIFI
        }
    }.getOrDefault(false)

    /**
     * 查找并强校验本机已缓存的目标版本安装包；若校验不通过则立即清理损坏文件。
     */
    suspend fun findVerifiedCachedApk(manifest: UpdateManifest): File? = withContext(Dispatchers.IO) {
        val expectedHash = manifest.sha256.trim()
        if (!SHA256_HEX.matches(expectedHash)) return@withContext null
        val target = cachedApkFile(manifest.versionCode)
        val canonicalDir = runCatching { updatesDir.canonicalFile }.getOrNull() ?: return@withContext null
        val canonicalTarget = runCatching { target.canonicalFile }.getOrNull() ?: return@withContext null
        if (!canonicalTarget.path.startsWith(canonicalDir.path + File.separator) ||
            !canonicalTarget.isFile || canonicalTarget.length() <= 0L
        ) {
            return@withContext null
        }
        val actualHash = runCatching { computeFileSha256(canonicalTarget) }.getOrNull()
        if (actualHash != null && expectedHash.equals(actualHash, ignoreCase = true)) {
            canonicalTarget
        } else {
            canonicalTarget.delete()
            null
        }
    }

    /**
     * 清理版本号不高于当前已安装版本的历史更新包，避免缓存目录残留大文件。
     */
    suspend fun cleanupOutdatedCachedApks(currentVersionCode: Int) = withContext(Dispatchers.IO) {
        val dir = updatesDir
        if (!dir.isDirectory) return@withContext
        dir.listFiles()?.forEach { file ->
            if (!file.isFile) return@forEach
            val match = APK_FILE_PATTERN.matchEntire(file.name) ?: return@forEach
            val code = match.groupValues[1].toIntOrNull() ?: return@forEach
            if (code <= currentVersionCode) {
                file.delete()
            }
        }
    }

    suspend fun checkUpdate(includeBeta: Boolean = false): UpdateCheckResult = withContext(Dispatchers.IO) {
        var lastError = "无法连接更新服务器"
        for (url in UpdateManifestParser.buildManifestUrls()) {
            try {
                val raw = manifestClient.readHttps(url) { body, job ->
                    val buffer = ByteArray(8192)
                    val out = ByteArrayOutputStream()
                    body.byteStream().use { input ->
                        while (true) {
                            job.ensureActive()
                            val count = input.read(buffer)
                            if (count == -1) break
                            if (out.size() + count > 512 * 1024) throw IOException("更新清单过大")
                            out.write(buffer, 0, count)
                        }
                    }
                    out.toString(Charsets.UTF_8.name())
                }
                val channels = UpdateManifestParser.parseChannels(raw)
                val stable = channels?.stable
                val beta = channels?.beta?.takeIf { includeBeta }
                val selectedBeta = beta != null &&
                    (stable == null || UpdateManifestParser.isNewer(beta, stable.versionCode, stable.versionName))
                val manifest = if (selectedBeta) beta else stable
                if (manifest == null) {
                    lastError = "更新清单格式无效"
                    continue
                }
                return@withContext if (UpdateManifestParser.isNewer(manifest, BuildConfig.VERSION_CODE, BuildConfig.VERSION_NAME)) {
                    UpdateCheckResult.Available(manifest, stable, selectedBeta)
                } else {
                    UpdateCheckResult.UpToDate(stable)
                }
            } catch (error: IOException) {
                lastError = error.message ?: "网络错误"
            }
        }
        UpdateCheckResult.Failure("检查更新失败：$lastError")
    }

    /**
     * 非计费 Wi-Fi 下静默预下载并校验 APK；若已在下载或已校验缓存则直接复用。
     * 返回 null 表示当前非非计费 Wi-Fi，已安全跳过。
     */
    suspend fun preloadApkOnWifiIfNeeded(manifest: UpdateManifest): Result<File>? {
        findVerifiedCachedApk(manifest)?.let { return Result.success(it) }
        if (!isUnmeteredWifi()) return null
        return downloadAndVerifyApk(manifest) {}
    }

    /** Reports progress on the IO dispatcher. A value of -1 indicates an unknown length. */
    suspend fun downloadAndVerifyApk(manifest: UpdateManifest, onProgress: (Int) -> Unit): Result<File> =
        coroutineScope {
            val expectedHash = manifest.sha256.trim()
            if (!SHA256_HEX.matches(expectedHash)) {
                return@coroutineScope Result.failure(IOException("更新清单缺少有效的 SHA-256 校验值，已拒绝下载"))
            }
            findVerifiedCachedApk(manifest)?.let { cached ->
                onProgress(100)
                return@coroutineScope Result.success(cached)
            }
            val key = "${manifest.versionCode}:${expectedHash.lowercase()}"
            val (deferred, progressFlow) = inFlightMutex.withLock {
                val active = inFlightDownload
                if (active != null && active.isActive && inFlightKey == key) {
                    active to inFlightProgress
                } else {
                    inFlightKey = key
                    inFlightProgress.value = 0
                    val launched = preloadScope.async {
                        try {
                            performSerializedDownload(manifest, expectedHash) { pct ->
                                inFlightProgress.value = pct
                            }
                        } finally {
                            inFlightMutex.withLock {
                                if (inFlightKey == key) {
                                    inFlightKey = null
                                    inFlightDownload = null
                                }
                            }
                        }
                    }
                    inFlightDownload = launched
                    launched to inFlightProgress
                }
            }
            val observer = launch(Dispatchers.IO) {
                progressFlow.collectLatest { pct ->
                    if (pct != null) onProgress(pct)
                }
            }
            try {
                deferred.await()
            } finally {
                observer.cancel()
            }
        }

    private suspend fun performSerializedDownload(
        manifest: UpdateManifest,
        expectedHash: String,
        onProgress: (Int) -> Unit,
    ): Result<File> = downloadMutex.withLock {
        withContext(Dispatchers.IO) {
            findVerifiedCachedApk(manifest)?.let { cached ->
                onProgress(100)
                return@withContext Result.success(cached)
            }
            val dir = updatesDir
            if (!dir.isDirectory && !dir.mkdirs()) {
                return@withContext Result.failure(IOException("无法创建更新缓存目录"))
            }
            val target = cachedApkFile(manifest.versionCode)
            val part = File(dir, "${target.name}.part")
            val urls = UpdateManifestParser.buildApkDownloadUrls(manifest.apkUrl, manifest.mirrors)
            if (urls.isEmpty()) {
                return@withContext Result.failure(IOException("更新清单缺少有效的 HTTPS 下载地址"))
            }
            var lastError = "所有下载源均失败"
            for ((index, url) in urls.withIndex()) {
                try {
                    downloadClient.readHttps(url) { body, job ->
                        streamApk(body, part, expectedHash, index < urls.lastIndex, job, onProgress)
                    }
                    coroutineContext.ensureActive()
                    if (target.exists()) target.delete()
                    if (!part.renameTo(target)) throw IOException("保存安装包失败")
                    dir.listFiles()?.filter { it != target && it.isFile && it.extension == "apk" }?.forEach { it.delete() }
                    onProgress(100)
                    return@withContext Result.success(target)
                } catch (error: IOException) {
                    lastError = error.message ?: "网络错误"
                } finally {
                    part.delete()
                }
            }
            Result.failure(IOException("下载失败：$lastError"))
        }
    }

    private fun computeFileSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(16384)
        FileInputStream(file).buffered().use { input ->
            while (true) {
                val count = input.read(buffer)
                if (count == -1) break
                digest.update(buffer, 0, count)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun installApk(apkFile: File): Boolean = runCatching {
        val file = apkFile.canonicalFile
        val dir = updatesDir.canonicalFile
        if (!file.path.startsWith(dir.path + File.separator) || !file.isFile) return false
        val packageManager = context.packageManager
        if (packageManager.getPackageArchiveInfo(file.path, 0)?.packageName != context.packageName) {
            file.delete()
            return false
        }
        if (!packageManager.canRequestPackageInstalls()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val permIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${context.packageName}"),
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                runCatching { context.startActivity(permIntent) }
            }
            return false
        }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
    }.getOrDefault(false)

    private fun streamApk(
        body: ResponseBody,
        part: File,
        expectedHash: String,
        hasFallback: Boolean,
        job: CoroutineContext,
        onProgress: (Int) -> Unit,
    ) {
        val total = body.contentLength()
        val digest = MessageDigest.getInstance("SHA-256")
        val startedAt = SystemClock.elapsedRealtime()
        var lastEmit = startedAt
        var downloaded = 0L
        onProgress(if (total > 0) 0 else -1)
        body.byteStream().buffered().use { input ->
            FileOutputStream(part).use { output ->
                val buffer = ByteArray(16384)
                while (true) {
                    job.ensureActive()
                    val count = input.read(buffer)
                    if (count == -1) break
                    output.write(buffer, 0, count)
                    digest.update(buffer, 0, count)
                    downloaded += count
                    val now = SystemClock.elapsedRealtime()
                    val elapsed = now - startedAt
                    if (hasFallback && elapsed >= 3000 && downloaded * 1000 / elapsed < 150 * 1024 &&
                        total > 0 && downloaded < total * 8 / 10
                    ) throw IOException("节点过慢，正在切换高速源")
                    if (total > 0 && now - lastEmit >= 160) {
                        lastEmit = now
                        onProgress((downloaded * 100.0 / total).roundToInt().coerceIn(0, 99))
                    }
                }
                output.fd.sync()
            }
        }
        val actualHash = digest.digest().joinToString("") { "%02x".format(it) }
        if (!SHA256_HEX.matches(expectedHash) || !expectedHash.equals(actualHash, ignoreCase = true)) {
            throw IOException("安装包校验失败（SHA256 不匹配）")
        }
    }

    private suspend fun <T> OkHttpClient.readHttps(
        source: String,
        readBody: (ResponseBody, CoroutineContext) -> T,
    ): T {
        var url = source.toHttpUrlOrNull() ?: throw IOException("更新地址无效")
        repeat(6) {
            if (!url.isHttps) throw IOException("仅允许 HTTPS 更新源")
            if (!isAllowedUpdateHost(url.host)) throw IOException("拒绝不受信任的更新源域名：${url.host}")
            val request = Request.Builder().url(url).header("User-Agent", "KeXiaoMiao-Updater/1.0 (Android)")
                .header("Cache-Control", "no-cache").build()
            val call = newCall(request)
            val (next, result) = suspendCancellableCoroutine { continuation ->
                continuation.invokeOnCancellation { call.cancel() }
                continuation.resumeWith(runCatching {
                    call.execute().use { response ->
                        if (response.code in REDIRECT_CODES) {
                            val redirect = response.header("Location")?.let(url::resolve)
                                ?: throw IOException("更新源重定向地址无效")
                            redirect to null
                        } else {
                            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
                            val body = response.body ?: throw IOException("更新源响应为空")
                            null to readBody(body, continuation.context)
                        }
                    }
                })
            }
            url = next ?: return checkNotNull(result)
        }
        throw IOException("更新源重定向次数过多")
    }

    private fun isAllowedUpdateHost(host: String): Boolean {
        val h = host.lowercase()
        return h in ALLOWED_EXACT_HOSTS || ALLOWED_SUFFIX_HOSTS.any { h.endsWith(it) }
    }

    private companion object {
        val REDIRECT_CODES = setOf(301, 302, 303, 307, 308)
        val SHA256_HEX = Regex("^[0-9a-fA-F]{64}$")
        val APK_FILE_PATTERN = Regex("^kexiaomiao-(\\d+)\\.apk(?:\\.part)?$")
        val ALLOWED_EXACT_HOSTS = setOf(
            "github.com",
            "raw.githubusercontent.com",
            "objects.githubusercontent.com",
            "release-assets.githubusercontent.com",
            "edgeone.gh-proxy.com",
            "gh-proxy.com",
            "ghfast.top",
            "cdn.jsdelivr.net",
        )
        val ALLOWED_SUFFIX_HOSTS = listOf(
            ".githubusercontent.com",
            ".github.com",
        )
    }
}
