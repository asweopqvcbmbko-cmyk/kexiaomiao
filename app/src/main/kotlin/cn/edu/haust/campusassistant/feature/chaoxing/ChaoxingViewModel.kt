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
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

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
                _uiState.update { it.copy(settings = st) }
            }
        }
        viewModelScope.launch {
            repository.manualDone.collect { done ->
                _uiState.update { it.copy(manualDone = done) }
            }
        }
        viewModelScope.launch {
            repository.downloadHistory.collect { hist ->
                _uiState.update { it.copy(downloadHistory = hist) }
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
            _uiState.update { it.copy(showLogin = false) }
            authController.cancel()
        }
        repository.updateSettings { it.copy(examSafeMode = enabled) }
        _uiState.update { it.copy(settings = repository.settings.value) }
        if (!enabled) refresh(force = true)
    }

    fun updateSettings(transform: (ChaoxingSettingsState) -> ChaoxingSettingsState) {
        repository.updateSettings(transform)
    }

    fun toggleIgnoreCourse(courseName: String) {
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

    fun recordDownload(record: ChaoxingDownloadRecord) {
        val state = _uiState.value
        if (!state.loggingOut && state.dashboard != null) repository.recordDownload(record)
    }

    fun clearDownloadHistory() = repository.clearDownloadHistory()

    fun removeDownloadHistory(id: String) = repository.removeDownloadHistory(id)

    fun restoreDownloadHistory(records: List<ChaoxingDownloadRecord>) {
        val state = _uiState.value
        if (!state.loggingOut && !state.showLogin && !state.authExpired && state.dashboard != null) {
            repository.restoreDownloadHistory(records)
        }
    }

    fun openLogin() {
        val state = _uiState.value
        if (state.loading || state.loggingOut || state.showLogin || state.settings.examSafeMode) return
        stopSync()
        _uiState.update { it.copy(showLogin = true, error = null) }
    }

    fun onAuthResult(result: SchoolAuthResult) {
        if (!_uiState.value.showLogin) return
        _uiState.update { it.copy(showLogin = false) }
        when (result) {
            is SchoolAuthResult.Completed -> loadDashboard(force = true, freshSession = true)
            is SchoolAuthResult.Failed -> loadDashboard(force = true, loginFailure = "学习通登录未完成")
            SchoolAuthResult.Cancelled -> Unit
        }
    }

    fun logout() {
        if (_uiState.value.loggingOut) return
        _uiState.update {
            ChaoxingUiState(
                loggingOut = true,
                settings = it.settings,
            )
        }
        authController.cancel()
        val pending = listOfNotNull(refreshJob, activitiesJob, progressJob, undoJob)
        pending.forEach { it.cancel() }
        viewModelScope.launch {
            pending.forEach { it.join() }
            val error = try {
                repository.logout()
                null
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                "退出学习通失败，请重试"
            }
            _uiState.update {
                ChaoxingUiState(
                    authExpired = true,
                    error = error,
                    settings = repository.settings.value,
                )
            }
        }
    }

    internal suspend fun resetLocalData(endSession: Boolean, clearCredentials: Boolean = false) {
        _uiState.update { it.copy(loggingOut = true, showLogin = false) }
        if (endSession) authController.cancel()
        try {
            val jobs = listOfNotNull(refreshJob, activitiesJob, progressJob, undoJob)
            jobs.forEach { it.cancel() }
            jobs.forEach { it.join() }
            if (endSession) repository.logout(clearCredentials) else repository.clearBusinessCache()
        } finally {
            _uiState.update {
                ChaoxingUiState(
                    authExpired = endSession || it.authExpired,
                    settings = repository.settings.value,
                    manualDone = repository.manualDone.value,
                    downloadHistory = repository.downloadHistory.value,
                )
            }
        }
    }

    private fun loadDashboard(force: Boolean, loginFailure: String? = null, freshSession: Boolean = false) {
        val state = _uiState.value
        if (state.showLogin || state.loggingOut || state.loading || state.settings.examSafeMode) return
        if (freshSession) undoJob?.cancel()
        _uiState.update {
            if (freshSession) {
                ChaoxingUiState(
                    loading = true,
                    settings = it.settings,
                    manualDone = it.manualDone,
                    downloadHistory = it.downloadHistory,
                )
            } else it.copy(loading = true, error = null)
        }
        refreshJob = viewModelScope.launch {
            if (freshSession) {
                listOfNotNull(activitiesJob, progressJob).forEach { it.join() }
                repository.clearBusinessCache()
            }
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
                    is ScrapeResult.AuthExpired -> idle.copy(authExpired = true, error = loginFailure)
                    is ScrapeResult.NetworkOrParseError -> idle.copy(error = loginFailure ?: result.detail)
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
