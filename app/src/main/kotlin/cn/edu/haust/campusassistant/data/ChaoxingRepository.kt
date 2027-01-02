package cn.edu.haust.campusassistant.data

import android.content.Context
import android.os.SystemClock
import cn.edu.haust.campusassistant.alarm.DdlAlertScheduler
import cn.edu.haust.campusassistant.core.network.CredentialState
import cn.edu.haust.campusassistant.core.network.CredentialsStore
import cn.edu.haust.campusassistant.core.network.SchoolHttpClient
import cn.edu.haust.campusassistant.core.network.SyncedCookieJar
import cn.edu.haust.campusassistant.core.network.WebVpnRouter
import cn.edu.haust.campusassistant.widget.CampusWidgetStore
import cn.edu.haust.scraper.chaoxing.ChaoxingActivity
import cn.edu.haust.scraper.chaoxing.ChaoxingCourse
import cn.edu.haust.scraper.chaoxing.ChaoxingCourseProgress
import cn.edu.haust.scraper.chaoxing.ChaoxingDashboard
import cn.edu.haust.scraper.chaoxing.ChaoxingDownloadRecord
import cn.edu.haust.scraper.chaoxing.ChaoxingParser
import cn.edu.haust.scraper.model.ScrapeResult
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

data class ChaoxingSettingsState(
    val ignoredCourses: List<String> = emptyList(),
    val autoLoadActivities: Boolean = true,
    val autoLoadProgress: Boolean = true,
    val hideNonTaskActivities: Boolean = true,
    val examSafeMode: Boolean = false,
)

data class ChaoxingSummary(
    val loggedIn: Boolean = false,
    val todoCount: Int = 0,
    val urgentCount: Int = 0,
    val examSafeMode: Boolean = false,
    val hasActiveExam: Boolean = false,
    val nextTitle: String? = null,
    val nextCourse: String? = null,
)

@Singleton
class ChaoxingRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val client: OkHttpClient,
    private val cookieJar: SyncedCookieJar,
    private val credentialsStore: CredentialsStore,
    private val router: WebVpnRouter,
) {
    private val prefs by lazy { context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE) }
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val sessionLock = Mutex()
    private val sessionGeneration = AtomicLong(0L)
    private val pEncCache = ConcurrentHashMap<String, Pair<String, Long>>()

    @Volatile
    private var lastAutoFetchElapsedMs: Long = 0L

    @Volatile
    private var lastActivitiesFetchMs: Long = 0L

    @Volatile
    private var lastProgressFetchMs: Long = 0L

    @Volatile
    private var cachedDashboard: ChaoxingDashboard? = null

    private val _settings = MutableStateFlow(readSettingsFromPrefs())
    val settings: StateFlow<ChaoxingSettingsState> = _settings.asStateFlow()

    private val _manualDone = MutableStateFlow(readManualDoneFromPrefs())
    val manualDone: StateFlow<Map<String, Long>> = _manualDone.asStateFlow()

    private val _downloadHistory = MutableStateFlow(readDownloadHistoryFromPrefs())
    val downloadHistory: StateFlow<List<ChaoxingDownloadRecord>> = _downloadHistory.asStateFlow()

    private val _summary = MutableStateFlow(ChaoxingSummary(examSafeMode = _settings.value.examSafeMode))
    val summary: StateFlow<ChaoxingSummary> = _summary.asStateFlow()

    fun isInAutoCooldown(): Boolean {
        val last = lastAutoFetchElapsedMs
        return last > 0L && (SystemClock.elapsedRealtime() - last) < AUTO_COOLDOWN_MS
    }

    fun clearAutoCooldown() {
        lastAutoFetchElapsedMs = 0L
    }

    fun updateSettings(transform: (ChaoxingSettingsState) -> ChaoxingSettingsState) {
        val next = transform(_settings.value)
        _settings.value = next
        prefs.edit()
            .putString(KEY_IGNORED_COURSES, json.encodeToString(next.ignoredCourses))
            .putBoolean(KEY_AUTO_ACTIVITIES, next.autoLoadActivities)
            .putBoolean(KEY_AUTO_PROGRESS, next.autoLoadProgress)
            .putBoolean(KEY_HIDE_NON_TASK, next.hideNonTaskActivities)
            .putBoolean(KEY_EXAM_SAFE, next.examSafeMode)
            .apply()
        recomputeSummary()
    }

    fun toggleManualDone(key: String): Boolean {
        val current = _manualDone.value.toMutableMap()
        val now = System.currentTimeMillis()
        val markedDone = if (current.containsKey(key)) {
            current.remove(key)
            false
        } else {
            current[key] = now
            true
        }
        val pruned = pruneManualDone(current, now)
        _manualDone.value = pruned
        prefs.edit().putString(KEY_MANUAL_DONE, json.encodeToString(pruned)).apply()
        recomputeSummary()
        return markedDone
    }

    fun unmarkManualDone(key: String) {
        val current = _manualDone.value
        if (!current.containsKey(key)) return
        val next = current - key
        _manualDone.value = next
        prefs.edit().putString(KEY_MANUAL_DONE, json.encodeToString(next)).apply()
        recomputeSummary()
    }

    fun recordDownload(record: ChaoxingDownloadRecord) {
        val next = (listOf(record) + _downloadHistory.value.filterNot { it.id == record.id }).take(50)
        _downloadHistory.value = next
        prefs.edit().putString(KEY_DOWNLOAD_HISTORY, json.encodeToString(next)).apply()
    }

    fun clearDownloadHistory() {
        _downloadHistory.value = emptyList()
        prefs.edit().remove(KEY_DOWNLOAD_HISTORY).apply()
    }

    fun removeDownloadHistory(id: String) {
        val next = _downloadHistory.value.filterNot { it.id == id }
        _downloadHistory.value = next
        prefs.edit().putString(KEY_DOWNLOAD_HISTORY, json.encodeToString(next)).apply()
    }

    fun restoreDownloadHistory(records: List<ChaoxingDownloadRecord>) {
        val next = (_downloadHistory.value + records)
            .distinctBy { it.id }
            .sortedByDescending { it.savedAt }
            .take(50)
        _downloadHistory.value = next
        prefs.edit().putString(KEY_DOWNLOAD_HISTORY, json.encodeToString(next)).apply()
    }

    suspend fun fetchDashboard(force: Boolean = false): ScrapeResult<ChaoxingDashboard> {
        if (_settings.value.examSafeMode) {
            cachedDashboard?.let { return ScrapeResult.StaleCache(it, it.fetchedAtEpochMs, "考试安全模式已开启，已暂停同步") }
            return ScrapeResult.NetworkOrParseError("chaoxing", "考试安全模式已开启，已暂停学习通请求")
        }
        if (force) {
            clearAutoCooldown()
        } else if (isInAutoCooldown()) {
            cachedDashboard?.let { return ScrapeResult.TrustedData(it, it.fetchedAtEpochMs) }
        }

        return sessionLock.withLock {
            withContext(Dispatchers.IO) {
                val generation = sessionGeneration.get()
                lastAutoFetchElapsedMs = SystemClock.elapsedRealtime()
                val sessionClient = buildSessionClient()
                suspend fun loadOnce(): ChaoxingDashboard {
                    val (works, exams) = coroutineScope {
                        val works = async {
                            ChaoxingParser.parseWorkListHtml(fetchText(sessionClient, ChaoxingParser.WORK_URL))
                        }
                        val primary = async {
                            ChaoxingParser.parseExamListHtml(fetchText(sessionClient, ChaoxingParser.EXAM_URL))
                        }
                        val table = async {
                            ChaoxingParser.parseExamListHtml(fetchText(sessionClient, ChaoxingParser.EXAM_TABLE_URL))
                        }
                        works.await() to ChaoxingParser.mergeExams(primary.await(), table.await())
                    }
                    val courses = ChaoxingParser.parseCourseListJson(
                        fetchText(sessionClient, ChaoxingParser.COURSE_LIST_URL, referer = ChaoxingParser.WORK_URL),
                    )
                    val (namedWorks, namedExams) = ChaoxingParser.enrichCourseNames(works, exams, courses)
                    val fetchedAt = System.currentTimeMillis()
                    val previous = cachedDashboard?.takeIf { courses.isNotEmpty() }
                    return ChaoxingDashboard(
                        works = namedWorks,
                        exams = namedExams,
                        courses = courses,
                        activities = previous?.activities.orEmpty(),
                        progress = previous?.progress.orEmpty(),
                        hasActiveExam = ChaoxingParser.hasActiveExam(namedExams, _manualDone.value.keys, fetchedAt),
                        fetchedAtEpochMs = fetchedAt,
                    )
                }
                try {
                    val dashboard = try {
                        loadOnce()
                    } catch (_: LoginRequired) {
                        if (warmupChaoxingPortal()) loadOnce() else throw LoginRequired()
                    }
                    if (generation != sessionGeneration.get()) {
                        return@withContext ScrapeResult.AuthExpired("chaoxing", "学习通会话已变更")
                    }
                    cachedDashboard = dashboard
                    recomputeSummary()
                    if (dashboard.works.isEmpty() && dashboard.exams.isEmpty() && dashboard.courses.isEmpty()) {
                        ScrapeResult.TrustedEmpty(dashboard.fetchedAtEpochMs)
                    } else {
                        ScrapeResult.TrustedData(dashboard, dashboard.fetchedAtEpochMs)
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: LoginRequired) {
                    ScrapeResult.AuthExpired("chaoxing", "请登录学习通")
                } catch (failure: HttpFailure) {
                    ScrapeResult.NetworkOrParseError("chaoxing", "学习通请求失败（HTTP ${failure.code}）")
                } catch (_: IOException) {
                    ScrapeResult.NetworkOrParseError("chaoxing", "无法连接学习通，请重试")
                } catch (_: Exception) {
                    ScrapeResult.NetworkOrParseError("chaoxing", "无法读取学习通列表，请重试")
                }
            }
        }
    }

    suspend fun fetchActivities(force: Boolean = false): ScrapeResult<List<ChaoxingActivity>> {
        if (_settings.value.examSafeMode) {
            return ScrapeResult.NetworkOrParseError("chaoxing", "考试安全模式已开启，已暂停同步")
        }
        val now = System.currentTimeMillis()
        if (!force && now - lastActivitiesFetchMs < ACTIVITIES_TTL_MS && cachedDashboard?.activities != null) {
            return ScrapeResult.TrustedData(cachedDashboard!!.activities, lastActivitiesFetchMs)
        }
        return withContext(Dispatchers.IO) {
            val generation = sessionGeneration.get()
            val sessionClient = buildSessionClient()
            try {
                val courses = cachedDashboard?.courses?.takeIf { it.isNotEmpty() }
                    ?: ChaoxingParser.parseCourseListJson(
                        fetchText(sessionClient, ChaoxingParser.COURSE_LIST_URL, referer = ChaoxingParser.WORK_URL),
                    )
                val selected = ChaoxingParser.filterByIgnoredCourses(courses, _settings.value.ignoredCourses) {
                    listOf(it.courseName, it.fullCourseName)
                }
                val gate = Semaphore(3)
                val all = coroutineScope {
                    selected.mapIndexed { idx, course ->
                        async {
                            gate.withPermit {
                                if (idx > 0) delay(80L)
                                val url = ChaoxingParser.activityListUrl(course.courseId, course.clazzId)
                                val raw = fetchText(sessionClient, url, referer = "${ChaoxingParser.MOBILE_ORIGIN}/")
                                ChaoxingParser.parseActivityListJson(raw, course)
                            }
                        }
                    }.awaitAll().flatten()
                }
                val fetchedAt = System.currentTimeMillis()
                if (generation != sessionGeneration.get()) {
                    return@withContext ScrapeResult.AuthExpired("chaoxing", "学习通会话已变更")
                }
                lastActivitiesFetchMs = fetchedAt
                cachedDashboard = cachedDashboard?.copy(activities = all, courses = courses)
                recomputeSummary()
                ScrapeResult.TrustedData(all, fetchedAt)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: LoginRequired) {
                ScrapeResult.AuthExpired("chaoxing", "学习通登录已过期")
            } catch (_: Exception) {
                ScrapeResult.NetworkOrParseError("chaoxing", "课堂活动读取失败，请重试")
            }
        }
    }

    suspend fun fetchProgress(force: Boolean = false): ScrapeResult<List<ChaoxingCourseProgress>> {
        if (_settings.value.examSafeMode) {
            return ScrapeResult.NetworkOrParseError("chaoxing", "考试安全模式已开启，已暂停同步")
        }
        val now = System.currentTimeMillis()
        if (!force && now - lastProgressFetchMs < PROGRESS_TTL_MS && cachedDashboard?.progress?.isNotEmpty() == true) {
            return ScrapeResult.TrustedData(cachedDashboard!!.progress, lastProgressFetchMs)
        }
        return withContext(Dispatchers.IO) {
            val generation = sessionGeneration.get()
            val sessionClient = buildSessionClient()
            try {
                val courses = cachedDashboard?.courses?.takeIf { it.isNotEmpty() }
                    ?: ChaoxingParser.parseCourseListJson(
                        fetchText(sessionClient, ChaoxingParser.COURSE_LIST_URL, referer = ChaoxingParser.WORK_URL),
                    )
                val selected = ChaoxingParser.filterByIgnoredCourses(courses, _settings.value.ignoredCourses) {
                    listOf(it.courseName, it.fullCourseName)
                }
                val gate = Semaphore(3)
                val items = coroutineScope {
                    selected.mapIndexed { idx, course ->
                        async {
                            gate.withPermit {
                                if (idx > 0) delay(80L)
                                fetchSingleCourseProgress(sessionClient, course)
                            }
                        }
                    }.awaitAll().filterNotNull()
                }
                val fetchedAt = System.currentTimeMillis()
                if (generation != sessionGeneration.get()) {
                    return@withContext ScrapeResult.AuthExpired("chaoxing", "学习通会话已变更")
                }
                lastProgressFetchMs = fetchedAt
                cachedDashboard = cachedDashboard?.copy(progress = items, courses = courses)
                ScrapeResult.TrustedData(items, fetchedAt)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: LoginRequired) {
                ScrapeResult.AuthExpired("chaoxing", "学习通登录已过期")
            } catch (_: Exception) {
                ScrapeResult.NetworkOrParseError("chaoxing", "课程进度读取失败，请重试")
            }
        }
    }

    private suspend fun fetchSingleCourseProgress(
        sessionClient: OkHttpClient,
        course: ChaoxingCourse,
    ): ChaoxingCourseProgress? {
        val cacheKey = "${course.courseId}:${course.clazzId}"
        val now = System.currentTimeMillis()
        var pEnc = course.pEnc.ifEmpty {
            pEncCache[cacheKey]?.takeIf { now - it.second < PENC_TTL_MS }?.first.orEmpty()
        }
        val indexUrl = ChaoxingParser.progressIndexUrl(course)
        if (pEnc.isEmpty()) {
            val html = fetchText(sessionClient, indexUrl)
            val scan = ChaoxingParser.parseProgressPageHtml(html)
            if (scan.loginRequired) throw LoginRequired()
            val done = scan.completed
            val total = scan.total
            if (done != null && total != null) {
                return ChaoxingParser.buildCourseProgress(course, done, total)
            }
            pEnc = scan.pEnc
            if (pEnc.isNotEmpty()) pEncCache[cacheKey] = pEnc to now
        }
        if (pEnc.isEmpty()) return null
        val jobRaw = fetchText(sessionClient, ChaoxingParser.progressJobUrl(course, pEnc), referer = indexUrl)
        val counts = ChaoxingParser.parseProgressJobJson(jobRaw) ?: return null
        return ChaoxingParser.buildCourseProgress(course, counts.first, counts.second)
    }

    /** Reads the inherited Keystore slots. Call on a worker thread. */
    fun hasLegacyCredentials(): Boolean {
        val status = credentialsStore.inspectLegacyStatus()
        return status.chaoxingV2.state == CredentialState.AVAILABLE ||
            status.chaoxingV1.state == CredentialState.AVAILABLE
    }

    suspend fun clearBusinessCache() = sessionLock.withLock { clearDashboardCache() }

    // A WebView login has no verified account ID. Clear the previous scope before
    // opening it, never after the new account has obtained its cookies.
    suspend fun logout(clearCredentials: Boolean = true) = withContext(Dispatchers.IO + NonCancellable) {
        sessionLock.withLock {
            try {
                for (host in CHAOXING_COOKIE_HOSTS) {
                    for (path in CHAOXING_COOKIE_PATHS) cookieJar.observeWebViewUrl("https://$host$path")
                }
                listOf(
                    ChaoxingParser.LOGIN_URL, ChaoxingParser.WORK_URL, ChaoxingParser.EXAM_URL,
                    ChaoxingParser.EXAM_TABLE_URL, ChaoxingParser.COURSE_LIST_URL, "https://i.chaoxing.com/base",
                ).forEach(cookieJar::observeWebViewUrl)
                cookieJar.clearDomainCookies("chaoxing.com")
            } finally {
                try {
                    clearAccountData()
                } finally {
                    if (clearCredentials) credentialsStore.clearChaoxing()
                }
            }
        }
    }

    private fun clearAccountData() {
        _manualDone.value = emptyMap()
        _downloadHistory.value = emptyList()
        _settings.update { it.copy(ignoredCourses = emptyList()) }
        try {
            // Persist the boundary in one edit on IO. Keep device preferences and downloaded files.
            check(prefs.edit()
                .remove(KEY_MANUAL_DONE)
                .remove(KEY_DOWNLOAD_HISTORY)
                .remove(KEY_IGNORED_COURSES)
                .commit())
        } finally {
            clearDashboardCache()
        }
    }

    private fun clearDashboardCache() {
        sessionGeneration.incrementAndGet()
        cachedDashboard = null
        lastAutoFetchElapsedMs = 0L
        lastActivitiesFetchMs = 0L
        lastProgressFetchMs = 0L
        pEncCache.clear()
        recomputeSummary()
    }

    private fun recomputeSummary() {
        val dash = cachedDashboard
        val st = _settings.value
        val done = _manualDone.value.keys
        if (dash == null) {
            _summary.value = ChaoxingSummary(examSafeMode = st.examSafeMode)
            CampusWidgetStore.updateChaoxingTodoCount(context, -1)
            DdlAlertScheduler.clearForLogout(context)
            return
        }
        val works = ChaoxingParser.filterByIgnoredCourses(dash.works, st.ignoredCourses) { listOf(it.course) }
        val exams = ChaoxingParser.filterByIgnoredCourses(dash.exams, st.ignoredCourses) { listOf(it.course) }
        val activities = ChaoxingParser.filterByIgnoredCourses(dash.activities, st.ignoredCourses) { listOf(it.courseName) }
        val todos = ChaoxingParser.buildTodos(
            works = works,
            exams = exams,
            activities = activities,
            hideNonTaskActivities = st.hideNonTaskActivities,
        ).filterNot { it.key in done }
        val next = todos.firstOrNull()
        _summary.value = ChaoxingSummary(
            loggedIn = true,
            todoCount = todos.size,
            urgentCount = todos.count { it.urgent },
            examSafeMode = st.examSafeMode,
            hasActiveExam = ChaoxingParser.hasActiveExam(exams, done),
            nextTitle = next?.title,
            nextCourse = next?.course,
        )
        CampusWidgetStore.updateChaoxingTodoCount(context, todos.size)
        DdlAlertScheduler.sync(
            context = context,
            works = dash.works,
            fetchedAtEpochMs = dash.fetchedAtEpochMs,
            ignoredCourses = st.ignoredCourses.toSet(),
            manualDone = done,
        )
    }

    private fun buildSessionClient(): OkHttpClient = client.newBuilder()
        .cookieJar(cookieJar.forSession())
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()

    private fun warmupChaoxingPortal(): Boolean = runCatching {
        val warmupClient = client.newBuilder()
            .cookieJar(cookieJar.forSession())
            .followRedirects(true)
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .build()
        val request = Request.Builder()
            .url("https://i.chaoxing.com/base")
            .header("User-Agent", SchoolHttpClient.USER_AGENT)
            .build()
        warmupClient.newCall(request).execute().use { response ->
            val finalUrl = response.request.url.toString()
            val body = response.body?.string().orEmpty()
            val ok = response.isSuccessful &&
                router.isAllowedAuthUrl(finalUrl) &&
                !ChaoxingParser.isLoginUrl(finalUrl) &&
                !ChaoxingParser.isLoginHtml(body)
            if (ok) cookieJar.flush()
            ok
        }
    }.getOrDefault(false)

    private fun readSettingsFromPrefs(): ChaoxingSettingsState {
        val ignored = runCatching {
            prefs.getString(KEY_IGNORED_COURSES, null)?.let { json.decodeFromString<List<String>>(it) }
        }.getOrNull().orEmpty()
        return ChaoxingSettingsState(
            ignoredCourses = ignored,
            autoLoadActivities = prefs.getBoolean(KEY_AUTO_ACTIVITIES, true),
            autoLoadProgress = prefs.getBoolean(KEY_AUTO_PROGRESS, true),
            hideNonTaskActivities = prefs.getBoolean(KEY_HIDE_NON_TASK, true),
            examSafeMode = prefs.getBoolean(KEY_EXAM_SAFE, false),
        )
    }

    private fun readManualDoneFromPrefs(): Map<String, Long> {
        val raw = runCatching {
            prefs.getString(KEY_MANUAL_DONE, null)?.let { json.decodeFromString<Map<String, Long>>(it) }
        }.getOrNull().orEmpty()
        return pruneManualDone(raw, System.currentTimeMillis())
    }

    private fun readDownloadHistoryFromPrefs(): List<ChaoxingDownloadRecord> = runCatching {
        prefs.getString(KEY_DOWNLOAD_HISTORY, null)?.let { json.decodeFromString<List<ChaoxingDownloadRecord>>(it) }
    }.getOrNull().orEmpty()

    private fun pruneManualDone(raw: Map<String, Long>, now: Long): Map<String, Long> =
        raw.filter { (k, v) -> k.isNotBlank() && v > 0L && now - v <= MANUAL_DONE_TTL_MS }

    private suspend fun fetchText(sessionClient: OkHttpClient, url: String, referer: String? = null): String {
        val request = Request.Builder().url(url).header("User-Agent", SchoolHttpClient.USER_AGENT).apply {
            if (referer != null) header("Referer", referer)
        }.build()
        val call = sessionClient.newCall(request)
        return suspendCancellableCoroutine { continuation ->
            continuation.invokeOnCancellation { call.cancel() }
            continuation.resumeWith(runCatching {
                call.execute().use { response -> response.readChaoxingText(request) }
            })
        }
    }

    private fun Response.readChaoxingText(original: Request): String {
        val finalUrl = request.url
        if (code == 401 || code in 300..399 ||
            generateSequence(this) { it.priorResponse }.any { ChaoxingParser.isLoginUrl(it.request.url.toString()) }
        ) throw LoginRequired()

        if (code == 403 || code == 429) throw HttpFailure(code)
        val text = body?.string().orEmpty()
        if (ChaoxingParser.isLoginHtml(text)) throw LoginRequired()
        if (!isSuccessful || !router.isAllowedAuthUrl(finalUrl.toString()) ||
            finalUrl.host != original.url.host || finalUrl.port != original.url.port
        ) throw HttpFailure(code)
        require(text.isNotBlank())
        return text
    }

    private class LoginRequired : Exception()
    private class HttpFailure(val code: Int) : IOException()

    private companion object {
        const val PREFS_NAME = "kexiaomiao_chaoxing_prefs"
        const val KEY_IGNORED_COURSES = "ignored_courses"
        const val KEY_AUTO_ACTIVITIES = "auto_load_activities"
        const val KEY_AUTO_PROGRESS = "auto_load_progress"
        const val KEY_HIDE_NON_TASK = "hide_non_task_activities"
        const val KEY_EXAM_SAFE = "exam_safe_mode"
        const val KEY_MANUAL_DONE = "manual_done"
        const val KEY_DOWNLOAD_HISTORY = "download_history"
        const val AUTO_COOLDOWN_MS = 60_000L
        const val ACTIVITIES_TTL_MS = 60_000L
        const val PROGRESS_TTL_MS = 10 * 60_000L
        const val PENC_TTL_MS = 6 * 60 * 60_000L
        const val MANUAL_DONE_TTL_MS = 180L * 24 * 60 * 60 * 1000L

        val CHAOXING_COOKIE_HOSTS = listOf(
            "passport2-api.chaoxing.com", "i.chaoxing.com", "mooc1-api.chaoxing.com",
            "notice.chaoxing.com", "mobilelearn.chaoxing.com", "stat2-ans.chaoxing.com", "im.chaoxing.com",
        )
        val CHAOXING_COOKIE_PATHS = listOf("/", "/work/", "/exam-ans/", "/v2/", "/widget/", "/mycourse/")
    }
}
