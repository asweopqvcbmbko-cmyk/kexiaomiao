package cn.edu.haust.campusassistant.feature.chaoxing

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cn.edu.haust.campusassistant.core.network.SchoolAuthResult
import cn.edu.haust.campusassistant.core.network.SchoolAuthWebViewController
import cn.edu.haust.campusassistant.core.network.SyncedCookieJar
import cn.edu.haust.campusassistant.core.network.WebVpnRouter
import cn.edu.haust.campusassistant.data.ChaoxingRepository
import cn.edu.haust.campusassistant.data.ChaoxingSettingsState
import cn.edu.haust.scraper.chaoxing.ChaoxingActivity
import cn.edu.haust.scraper.chaoxing.ChaoxingCourseProgress
import cn.edu.haust.scraper.chaoxing.ChaoxingDashboard
import cn.edu.haust.scraper.chaoxing.ChaoxingDownloadRecord
import cn.edu.haust.scraper.chaoxing.ChaoxingParser
import cn.edu.haust.scraper.model.ScrapeResult
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal const val CHAOXING_REFRESH_INTERVAL_MS = 60_000L

data class ChaoxingUndoToast(
    val key: String,
    val title: String,
)

data class ChaoxingUiState(
    val loading: Boolean = false,
    val activitiesLoading: Boolean = false,
    val progressLoading: Boolean = false,
    val dashboard: ChaoxingDashboard? = null,
    val activities: List<ChaoxingActivity> = emptyList(),
    val progress: List<ChaoxingCourseProgress> = emptyList(),
    val activitiesError: String? = null,
    val progressError: String? = null,
    val authExpired: Boolean = false,
    val error: String? = null,
    val showLogin: Boolean = false,
    val loggingOut: Boolean = false,
    val settings: ChaoxingSettingsState = ChaoxingSettingsState(),
    val manualDone: Map<String, Long> = emptyMap(),
    val downloadHistory: List<ChaoxingDownloadRecord> = emptyList(),
    val undoToast: ChaoxingUndoToast? = null,
    val sessionId: Long = 0,
    val confirmRelogin: Boolean = false,
) {
    val inProgressExamCount: Int
        get() {
            val exams = dashboard?.exams.orEmpty()
            val filtered = ChaoxingParser.filterByIgnoredCourses(exams, settings.ignoredCourses) { listOf(it.course) }
            return filtered.count {
                !it.finished && !ChaoxingParser.isExamExpired(it) &&
                    ChaoxingParser.getExamKey(it) !in manualDone.keys &&
                    ChaoxingParser.isExamInProgress(it)
            }
        }

    val examSafeModeActive: Boolean
        get() = settings.examSafeMode || inProgressExamCount > 0
}

@HiltViewModel
class ChaoxingViewModel @Inject constructor(
    private val repository: ChaoxingRepository,
    router: WebVpnRouter,
    cookieJar: SyncedCookieJar,
) : ViewModel() {
    private val _uiState = MutableStateFlow(
        ChaoxingUiState(
            settings = repository.settings.value,
            manualDone = repository.manualDone.value,
            downloadHistory = repository.downloadHistory.value,
        ),
    )
    val uiState = _uiState.asStateFlow()
    val authController = SchoolAuthWebViewController(router, cookieJar)

    private var refreshJob: Job? = null
    private var activitiesJob: Job? = null
    private var progressJob: Job? = null
    private var undoJob: Job? = null

    init {
        viewModelScope.launch {
            repository.settings.collect { st ->
                _uiState.update { if (it.loggingOut) it else it.copy(settings = st) }
            }
        }
        viewModelScope.launch {
            repository.manualDone.collect { done ->
                _uiState.update { if (it.loggingOut) it else it.copy(manualDone = done) }
            }
        }
        viewModelScope.launch {
            repository.downloadHistory.collect { hist ->
                _uiState.update { if (it.loggingOut) it else it.copy(downloadHistory = hist) }
            }
        }
    }

    fun refreshAutomatically() {
        val state = _uiState.value
        if (state.settings.examSafeMode || state.inProgressExamCount > 0 || state.authExpired || state.error != null) return
        if (repository.isInAutoCooldown()) return
        loadDashboard(force = false)
    }

    fun refresh(force: Boolean = true) = loadDashboard(force = force)

    fun loadActivities(force: Boolean = false) {
        val state = _uiState.value
        if (!state.canReadCourses || state.activitiesLoading) return
        activitiesJob?.cancel()
        _uiState.update { it.copy(activitiesLoading = true, activitiesError = null) }
        activitiesJob = viewModelScope.launch {
            when (val res = repository.fetchActivities(force = force)) {
                is ScrapeResult.TrustedData -> _uiState.update {
                    it.copy(activitiesLoading = false, activities = res.data, activitiesError = null)
                }
                is ScrapeResult.TrustedEmpty -> _uiState.update {
                    it.copy(activitiesLoading = false, activities = emptyList(), activitiesError = null)
                }
                is ScrapeResult.AuthExpired -> _uiState.update { cur ->
                    if (cur.dashboard != null) {
                        cur.copy(activitiesLoading = false, activitiesError = "课堂活动会话需刷新，请点击重试")
                    } else {
                        cur.copy(activitiesLoading = false, authExpired = true, activitiesError = "学习通登录已过期")
                    }
                }
                is ScrapeResult.NetworkOrParseError -> _uiState.update {
                    it.copy(activitiesLoading = false, activitiesError = res.detail)
                }
                is ScrapeResult.StaleCache -> _uiState.update {
                    it.copy(activitiesLoading = false, activities = res.cachedData, activitiesError = res.refreshError)
                }
                is ScrapeResult.NotIntegrated -> _uiState.update {
                    it.copy(activitiesLoading = false, activitiesError = "暂不支持")
                }
            }
        }
    }

    fun loadProgress(force: Boolean = false) {
        val state = _uiState.value
        if (!state.canReadCourses || state.progressLoading) return
        progressJob?.cancel()
        _uiState.update { it.copy(progressLoading = true, progressError = null) }
        progressJob = viewModelScope.launch {
            when (val res = repository.fetchProgress(force = force)) {
                is ScrapeResult.TrustedData -> _uiState.update {
                    it.copy(progressLoading = false, progress = res.data, progressError = null)
                }
                is ScrapeResult.TrustedEmpty -> _uiState.update {
                    it.copy(progressLoading = false, progress = emptyList(), progressError = null)
                }
                is ScrapeResult.AuthExpired -> _uiState.update { cur ->
                    if (cur.dashboard != null) {
                        cur.copy(progressLoading = false, progressError = "课程进度会话需刷新，请点击重试")
                    } else {
                        cur.copy(progressLoading = false, authExpired = true, progressError = "学习通登录已过期")
                    }
                }
                is ScrapeResult.NetworkOrParseError -> _uiState.update {
                    it.copy(progressLoading = false, progressError = res.detail)
                }
                is ScrapeResult.StaleCache -> _uiState.update {
                    it.copy(progressLoading = false, progress = res.cachedData, progressError = res.refreshError)
                }
                is ScrapeResult.NotIntegrated -> _uiState.update {
                    it.copy(progressLoading = false, progressError = "暂不支持")
                }
            }
        }
    }

    private val ChaoxingUiState.canReadCourses: Boolean
        get() = dashboard != null && !authExpired && !loggingOut && !showLogin && !settings.examSafeMode

    private fun stopSync() {
        refreshJob?.cancel()
        activitiesJob?.cancel()
        progressJob?.cancel()
        _uiState.update { it.copy(loading = false, activitiesLoading = false, progressLoading = false) }
    }

    fun toggleExamSafeMode(enabled: Boolean) {
        if (enabled) {
            stopSync()
            dismissRelogin()
            if (_uiState.value.showLogin) endSession()
        }
        repository.updateSettings { it.copy(examSafeMode = enabled) }
        _uiState.update { it.copy(settings = repository.settings.value) }
        if (!enabled) refresh(force = true)
    }

    fun updateSettings(transform: (ChaoxingSettingsState) -> ChaoxingSettingsState) {
        repository.updateSettings(transform)
    }

    fun toggleIgnoreCourse(courseName: String) {
        if (_uiState.value.loggingOut || _uiState.value.showLogin) return
        val norm = ChaoxingParser.normalizeCourseForFilter(courseName)
        repository.updateSettings { st ->
            val exists = st.ignoredCourses.any { ChaoxingParser.normalizeCourseForFilter(it) == norm }
            val next = if (exists) {
                st.ignoredCourses.filterNot { ChaoxingParser.normalizeCourseForFilter(it) == norm }
            } else {
                st.ignoredCourses + courseName.trim()
            }
            st.copy(ignoredCourses = next)
        }
    }

    fun toggleManualDone(key: String, title: String) {
        if (_uiState.value.loggingOut || _uiState.value.dashboard == null) return
        val markedDone = repository.toggleManualDone(key)
        if (markedDone) {
            undoJob?.cancel()
            _uiState.update { it.copy(undoToast = ChaoxingUndoToast(key, title)) }
            undoJob = viewModelScope.launch {
                delay(4200L)
                _uiState.update { cur -> if (cur.undoToast?.key == key) cur.copy(undoToast = null) else cur }
            }
        } else {
            _uiState.update { cur -> if (cur.undoToast?.key == key) cur.copy(undoToast = null) else cur }
        }
    }

    fun undoManualDone() {
        val toast = _uiState.value.undoToast ?: return
        undoJob?.cancel()
        _uiState.update { it.copy(undoToast = null) }
        repository.unmarkManualDone(toast.key)
    }

    // Authorization expiry does not change ownership of an already cached dashboard.
    // Only the account that initiated the local action may finish it.
    private fun acceptsHistory(sessionId: Long): Boolean {
        val state = _uiState.value
        return sessionId == state.sessionId && state.dashboard != null && !state.loggingOut && !state.showLogin
    }

    fun recordDownload(sessionId: Long, record: ChaoxingDownloadRecord) {
        if (acceptsHistory(sessionId)) repository.recordDownload(record)
    }

    fun clearDownloadHistory(sessionId: Long) {
        if (acceptsHistory(sessionId)) repository.clearDownloadHistory()
    }

    fun removeDownloadHistory(sessionId: Long, id: String) {
        if (acceptsHistory(sessionId)) repository.removeDownloadHistory(id)
    }

    fun restoreDownloadHistory(sessionId: Long, records: List<ChaoxingDownloadRecord>) {
        if (acceptsHistory(sessionId)) repository.restoreDownloadHistory(records)
    }

    fun requestLogin() {
        val state = _uiState.value
        if (state.loggingOut || state.showLogin || state.settings.examSafeMode) return
        if (state.dashboard != null || state.manualDone.isNotEmpty() ||
            state.downloadHistory.isNotEmpty() || state.settings.ignoredCourses.isNotEmpty()
        ) {
            _uiState.update { it.copy(confirmRelogin = true) }
        } else openLogin()
    }

    fun dismissRelogin() = _uiState.update { it.copy(confirmRelogin = false) }

    internal fun openLogin() {
        val state = _uiState.value
        if (state.loggingOut || state.showLogin || state.settings.examSafeMode) return
        endSession(relogin = true)
    }

    fun onAuthResult(sessionId: Long, result: SchoolAuthResult) {
        val state = _uiState.value
        if (!state.showLogin || sessionId != state.sessionId) return
        when (result) {
            is SchoolAuthResult.Completed -> {
                _uiState.update { it.copy(showLogin = false, authExpired = false) }
                loadDashboard(force = true)
            }
            // A dismissed WebView may already have received some cookies.
            is SchoolAuthResult.Failed -> endSession(message = "学习通登录未完成")
            SchoolAuthResult.Cancelled -> endSession()
        }
    }

    fun logout() = endSession(clearCredentials = true)

    private fun endSession(relogin: Boolean = false, clearCredentials: Boolean = false, message: String? = null) {
        if (_uiState.value.loggingOut) return
        val nextSession = _uiState.value.sessionId + 1
        viewModelScope.launch {
            val error = try {
                resetLocalData(endSession = true, clearCredentials = clearCredentials)
                message
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                "学习通会话清理失败，请重试"
            }
            _uiState.update { state ->
                if (state.sessionId != nextSession) state
                else state.copy(
                    showLogin = relogin && error == null && !state.settings.examSafeMode,
                    error = error,
                )
            }
        }
    }

    internal suspend fun resetLocalData(endSession: Boolean, clearCredentials: Boolean = false) {
        val before = _uiState.value
        val nextSession = before.sessionId + 1
        _uiState.value = ChaoxingUiState(
            sessionId = nextSession,
            loggingOut = true,
            settings = before.settings.copy(ignoredCourses = emptyList()),
        )
        authController.cancel()
        val jobs = listOfNotNull(refreshJob, activitiesJob, progressJob, undoJob)
        jobs.forEach { it.cancel() }
        withContext(NonCancellable) {
            try {
                jobs.forEach { it.join() }
                if (endSession) repository.logout(clearCredentials) else repository.clearBusinessCache()
            } finally {
                _uiState.update { state ->
                    if (state.sessionId != nextSession) state
                    else ChaoxingUiState(
                        sessionId = nextSession,
                        authExpired = endSession || before.authExpired,
                        settings = repository.settings.value,
                        manualDone = repository.manualDone.value,
                        downloadHistory = repository.downloadHistory.value,
                    )
                }
            }
        }
    }

    private fun loadDashboard(force: Boolean) {
        val state = _uiState.value
        if (state.showLogin || state.loggingOut || state.loading || state.settings.examSafeMode) return
        _uiState.update { it.copy(loading = true, error = null) }
        refreshJob = viewModelScope.launch {
            val result = repository.fetchDashboard(force = force)
            _uiState.update { current ->
                val idle = current.copy(loading = false)
                when (result) {
                    is ScrapeResult.TrustedData -> idle.copy(
                        dashboard = result.data,
                        activities = result.data.activities,
                        progress = result.data.progress,
                        authExpired = false,
                    )
                    is ScrapeResult.TrustedEmpty -> idle.copy(
                        dashboard = ChaoxingDashboard(emptyList(), emptyList(), fetchedAtEpochMs = result.fetchedAtEpochMs),
                        activities = emptyList(), progress = emptyList(),
                        activitiesError = null, progressError = null,
                        authExpired = false,
                    )
                    is ScrapeResult.AuthExpired -> idle.copy(authExpired = true)
                    is ScrapeResult.NetworkOrParseError -> idle.copy(error = result.detail)
                    is ScrapeResult.StaleCache -> idle.copy(dashboard = result.cachedData, error = result.refreshError)
                    is ScrapeResult.NotIntegrated -> idle.copy(error = "学习通暂不可用")
                }
            }
            val after = _uiState.value
            if (result is ScrapeResult.TrustedData && after.canReadCourses) {
                if (after.settings.autoLoadActivities) loadActivities(force = force)
                if (after.settings.autoLoadProgress) loadProgress(force = force)
            }
        }
    }
}
