package cn.edu.haust.campusassistant.feature.main

import cn.edu.haust.campusassistant.core.designsystem.AccentPaletteMode
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cn.edu.haust.campusassistant.BuildConfig
import cn.edu.haust.campusassistant.core.database.AppPreferencesDataStore
import cn.edu.haust.campusassistant.core.database.AppSettings
import cn.edu.haust.campusassistant.core.network.CampusService
import cn.edu.haust.campusassistant.core.network.RouteMode
import cn.edu.haust.campusassistant.core.network.SavedCredentials
import cn.edu.haust.campusassistant.core.network.SchoolAuthResult
import cn.edu.haust.campusassistant.core.network.SchoolAuthWebViewController
import cn.edu.haust.campusassistant.core.network.SchoolLoginOutcome
import cn.edu.haust.campusassistant.core.network.SyncedCookieJar
import cn.edu.haust.campusassistant.core.network.WebVpnRouter
import cn.edu.haust.campusassistant.core.push.AlarmDelivery
import cn.edu.haust.campusassistant.core.push.LivePreviewResult
import cn.edu.haust.campusassistant.core.push.NativePushManager
import cn.edu.haust.campusassistant.data.AppUpdaterRepository
import cn.edu.haust.campusassistant.data.CampusRepository
import cn.edu.haust.campusassistant.data.ChaoxingRepository
import cn.edu.haust.campusassistant.data.ChargerRepository
import cn.edu.haust.campusassistant.data.ClassroomRepository
import cn.edu.haust.campusassistant.data.UpdateCheckResult
import cn.edu.haust.campusassistant.feature.electives.EamsElectivesClient
import cn.edu.haust.campusassistant.feature.evaluation.EamsEvaluationClient
import cn.edu.haust.campusassistant.feature.map.CampusMapRepository
import cn.edu.haust.campusassistant.feature.profile.ProfileDiagnosticLog
import cn.edu.haust.campusassistant.feature.profile.ProfileUpdateState
import cn.edu.haust.scraper.model.DataTrustLevel
import cn.edu.haust.scraper.updater.UpdateManifest
import dagger.hilt.android.lifecycle.HiltViewModel
import java.io.IOException
import java.security.GeneralSecurityException
import javax.inject.Inject
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

data class CampusActivityState(
    val starting: Boolean = true,
    val refreshing: Boolean = false,
    val changingAccount: Boolean = false,
    val message: String? = null,
)

data class CampusLoginState(
    val visible: Boolean = false,
    val username: String = "",
    val submitting: Boolean = false,
    val statusText: String? = null,
    val error: String? = null,
    val hasSavedPassword: Boolean = false,
    val savedUsername: String = "",
)

class AutomatedWebAuth(
    val startUrl: String,
    val credentials: SavedCredentials?,
    val idToken: String?,
    val silentOnly: Boolean,
    val manual: Boolean = false,
) {
    override fun toString(): String = "AutomatedWebAuth(silentOnly=$silentOnly)"
}

@HiltViewModel
class MainShellViewModel @Inject constructor(
    private val repository: CampusRepository,
    private val push: NativePushManager,
    private val updater: AppUpdaterRepository,
    private val preferences: AppPreferencesDataStore,
    private val chaoxingRepository: ChaoxingRepository,
    private val chargerRepository: ChargerRepository,
    private val classroomRepository: ClassroomRepository,
    val campusMapRepository: CampusMapRepository,
    private val router: WebVpnRouter,
    cookies: SyncedCookieJar,
) : ViewModel() {
    private class InteractiveLogin(
        val username: String,
        val password: String,
        val remember: Boolean,
        val silent: Boolean,
        val manual: Boolean = false,
        val showResultOnComplete: Boolean = false,
        val onSilentComplete: ((Boolean) -> Unit)? = null,
    )

    val data = repository.data
    val chaoxingSummary = chaoxingRepository.summary
    val chargerSnapshot = chargerRepository.snapshot
    val settings = repository.settings.stateIn(viewModelScope, SharingStarted.Eagerly, AppSettings())
    val selectedCampus = preferences.selectedCampus
        .map { if (it == "kaiyuan") cn.edu.haust.scraper.campusmap.MapCampusId.KAIYUAN else cn.edu.haust.scraper.campusmap.MapCampusId.XIYUAN }
        .stateIn(viewModelScope, SharingStarted.Eagerly, cn.edu.haust.scraper.campusmap.MapCampusId.KAIYUAN)
    val pendingRoute = push.pendingRoute
    val hideFromRecents = push.changes.map { push.hideFromRecents }
        .stateIn(viewModelScope, SharingStarted.Eagerly, push.hideFromRecents)
    val authController = SchoolAuthWebViewController(router, cookies)

    private val activityState = MutableStateFlow(CampusActivityState())
    val activity = activityState.asStateFlow()
    private val loginState = MutableStateFlow(CampusLoginState())
    val login = loginState.asStateFlow()
    private val webAuthState = MutableStateFlow<AutomatedWebAuth?>(null)
    val webAuth = webAuthState.asStateFlow()
    private val updateState = MutableStateFlow(ProfileUpdateState())
    internal val update = updateState.asStateFlow()
    private val authSessionVersionState = MutableStateFlow(0)
    val authSessionVersion = authSessionVersionState.asStateFlow()
    internal val profileDiagnosticLog = ProfileDiagnosticLog()

    private fun notifyAuthSessionRefreshed() {
        EamsElectivesClient.onAuthSessionRefreshed()
        EamsEvaluationClient.onAuthSessionRefreshed()
        authSessionVersionState.update { it + 1 }
    }

    private var work: Job? = null
    private var interactive: InteractiveLogin? = null

    init {
        viewModelScope.launch {
            data.map { it.username }.distinctUntilChanged().drop(1).collect { profileDiagnosticLog.clear() }
        }
        repository.silentWebViewRecover = { outcome ->
            val creds = outcome.savedCredentials
            if (creds == null || login.value.visible || webAuth.value != null || activity.value.changingAccount) {
                false
            } else {
                val deferred = CompletableDeferred<Boolean>()
                withContext(Dispatchers.Main.immediate) {
                    if (login.value.visible || webAuth.value != null || activity.value.changingAccount) {
                        deferred.complete(false)
                    } else {
                        interactive = InteractiveLogin(
                            username = creds.username,
                            password = creds.password,
                            remember = true,
                            silent = true,
                            showResultOnComplete = false,
                            onSilentComplete = { deferred.complete(it) },
                        )
                        webAuthState.value = AutomatedWebAuth(
                            startUrl = outcome.startUrl,
                            credentials = creds,
                            idToken = outcome.idToken,
                            silentOnly = true,
                        )
                    }
                }
                try {
                    withTimeoutOrNull(55_000L) { deferred.await() } ?: false
                } finally {
                    if (!deferred.isCompleted) deferred.complete(false)
                }
            }
        }
        runWork {
            try {
                repository.loadCache()
                if (repository.settings.first().activeUsername.isBlank()) {
                    handleSilentAttempt(repository.trySilentAutoLogin(), showResultOnComplete = false)
                } else {
                    repository.refresh()
                    if (repository.hasPendingSilentInteractive()) {
                        profileDiagnosticLog.recordNote("auth", "startup silent relogin switching to webview")
                        handleSilentAttempt(repository.trySilentAutoLogin(), showResultOnComplete = false)
                    } else if (data.value.authExpired) {
                        profileDiagnosticLog.recordNote("auth", "startup refresh authExpired (no pending webview)")
                    }
                }
            } finally {
                activityState.update { it.copy(starting = false) }
            }
        }
    }

    private suspend fun handleSilentAttempt(
        outcome: SchoolLoginOutcome?,
        showResultOnComplete: Boolean = false,
    ) {
        when (outcome) {
            is SchoolLoginOutcome.Success -> {
                profileDiagnosticLog.recordNote("auth", "silent relogin ok (okHttp)")
                notifyAuthSessionRefreshed()
                refreshData(showResult = showResultOnComplete)
            }
            is SchoolLoginOutcome.NeedsInteractiveAuth -> {
                val creds = outcome.savedCredentials
                if (creds == null) {
                    profileDiagnosticLog.recordNote("auth", "silent webview skipped: no saved creds")
                    repository.markAuthExpired()
                    if (showResultOnComplete) {
                        profileDiagnosticLog.record(ProfileDiagnosticLog.Event.AUTH_EXPIRED)
                        report("教务登录已过期，请重新登录")
                    }
                    return
                }
                interactive = InteractiveLogin(
                    username = creds.username,
                    password = creds.password,
                    remember = true,
                    silent = true,
                    showResultOnComplete = showResultOnComplete,
                )
                webAuthState.value = AutomatedWebAuth(
                    startUrl = outcome.startUrl,
                    credentials = creds,
                    idToken = outcome.idToken,
                    silentOnly = true,
                )
            }
            is SchoolLoginOutcome.InvalidCredentials -> {
                profileDiagnosticLog.recordNote("auth", "silent relogin invalid credentials")
                repository.markAuthExpired(outcome.message)
                if (showResultOnComplete) {
                    profileDiagnosticLog.record(ProfileDiagnosticLog.Event.AUTH_EXPIRED)
                    report(outcome.message)
                }
            }
            is SchoolLoginOutcome.AccountLocked -> {
                profileDiagnosticLog.recordNote("auth", "silent relogin blocked by lockout fuse")
                repository.markAuthExpired(outcome.message)
                if (showResultOnComplete) {
                    profileDiagnosticLog.record(ProfileDiagnosticLog.Event.AUTH_EXPIRED)
                    report(outcome.message)
                }
            }
            is SchoolLoginOutcome.NetworkError -> {
                profileDiagnosticLog.recordNote("auth", "silent relogin transient network error")
                if (showResultOnComplete) report(outcome.message)
            }
            null -> {
                profileDiagnosticLog.recordNote("auth", "silent relogin skipped (no creds or cooldown)")
                if (showResultOnComplete && data.value.authExpired) {
                    profileDiagnosticLog.record(ProfileDiagnosticLog.Event.AUTH_EXPIRED)
                    report("教务登录已过期，请重新登录")
                }
            }
        }
    }

    fun refresh() {
        if (login.value.visible || activity.value.starting || activity.value.changingAccount) return
        runWork { refreshData(showResult = true) }
    }

    private fun cancelSilentWebAuthIfActive() {
        val activeWebAuth = webAuth.value
        val pending = interactive
        if (activeWebAuth?.silentOnly == true || pending?.silent == true) {
            interactive = null
            webAuthState.value = null
            pending?.onSilentComplete?.invoke(false)
            authController.cancel()
        }
    }

    fun openLogin() {
        if (activity.value.changingAccount) return
        cancelSilentWebAuthIfActive()
        loginState.value = CampusLoginState(visible = true, username = data.value.username)
        viewModelScope.launch {
            val savedUser = repository.readSavedSchoolUsername() ?: return@launch
            loginState.update { cur ->
                if (!cur.visible) cur
                else cur.copy(
                    username = cur.username.ifBlank { savedUser },
                    hasSavedPassword = true,
                    savedUsername = savedUser,
                )
            }
        }
    }

    fun closeLogin() {
        cancelSilentWebAuthIfActive()
        if (login.value.submitting || webAuth.value != null) return
        interactive = null
        loginState.value = CampusLoginState()
    }

    fun onWebAuthStatus(text: String) {
        if (login.value.visible) {
            loginState.update { it.copy(statusText = text) }
        }
    }

    fun loginWithPassword(username: String, password: String, remember: Boolean) {
        cancelSilentWebAuthIfActive()
        if (!login.value.visible || login.value.submitting || webAuth.value != null) return
        val trimmed = username.trim()
        val useSavedPassword = password.isEmpty() && login.value.hasSavedPassword && trimmed == login.value.savedUsername
        if (trimmed.isBlank() || (password.isEmpty() && !useSavedPassword)) {
            loginState.update { it.copy(error = "请输入学号和密码") }
            return
        }
        loginState.update {
            it.copy(
                username = trimmed,
                submitting = true,
                statusText = if (useSavedPassword) "正在使用已记住密码认证…" else "正在连接统一身份认证…",
                error = null,
            )
        }
        replaceWork {
            var keepSubmitting = false
            try {
                val effectivePassword = if (useSavedPassword) {
                    repository.readSavedSchoolCredentials(trimmed)?.password.orEmpty()
                } else {
                    password
                }
                if (effectivePassword.isEmpty()) {
                    loginState.update {
                        it.copy(error = "未读取到已记住的密码，请重新输入", hasSavedPassword = false)
                    }
                    return@replaceWork
                }
                val result = repository.login(trimmed, effectivePassword, remember)
                if (result is SchoolLoginOutcome.NeedsInteractiveAuth) {
                    keepSubmitting = true
                    interactive = InteractiveLogin(trimmed, if (remember) effectivePassword else "", remember, silent = false)
                    loginState.update { it.copy(statusText = result.reason.ifBlank { "正在自动通过校园网关认证…" }) }
                    webAuthState.value = AutomatedWebAuth(
                        startUrl = result.startUrl,
                        credentials = SavedCredentials(trimmed, effectivePassword),
                        idToken = result.idToken,
                        silentOnly = false,
                    )
                } else {
                    handleLogin(result)
                }
            } catch (_: IOException) {
                loginState.update { it.copy(error = "无法连接教务服务，请重试") }
            } catch (_: GeneralSecurityException) {
                loginState.update { it.copy(error = "无法保存教务凭据，请重试") }
            } finally {
                if (!keepSubmitting) {
                    loginState.update { it.copy(submitting = false, statusText = null) }
                }
            }
        }
    }

    fun isAuthLanding(url: String): Boolean {
        val parsed = url.toHttpUrlOrNull() ?: return false
        return parsed.isHttps && parsed.port == 443 && parsed.username.isEmpty() && parsed.password.isEmpty() &&
            parsed.host in setOf(CampusService.EAMS.directHost, CampusService.EAMS.webVpnHost) &&
            parsed.encodedPath in setOf(CampusRepository.HOME, CampusRepository.TIMETABLE_INDEX) &&
            parsed.queryParameter("ticket") == null
    }

    fun openManualLogin(username: String) {
        cancelSilentWebAuthIfActive()
        if (!login.value.visible || login.value.submitting || webAuth.value != null) return
        val expected = username.trim().ifBlank { data.value.username }
        loginState.update { it.copy(username = expected, submitting = true, statusText = "正在打开统一身份认证…", error = null) }
        replaceWork {
            var opened = false
            try {
                repository.prepareManualLogin(expected)
                val config = repository.settings.first()
                val route = if (config.routeMode == RouteMode.DIRECT.name) RouteMode.DIRECT else RouteMode.WEBVPN
                interactive = InteractiveLogin(
                    expected, "", config.activeUsername.isNotBlank() && config.rememberPassword, silent = false, manual = true,
                )
                webAuthState.value = AutomatedWebAuth(
                    router.resolveUrl(CampusService.EAMS, CampusRepository.HOME, route),
                    credentials = null, idToken = null, silentOnly = false, manual = true,
                )
                opened = true
            } finally {
                if (!opened) loginState.update { it.copy(submitting = false, statusText = null, error = "无法打开统一身份认证") }
            }
        }
    }

    fun onWebAuthResult(result: SchoolAuthResult) {
        val pending = interactive ?: return
        interactive = null
        webAuthState.value = null
        val launchCompletion: (suspend () -> Unit) -> Unit = { block ->
            if (pending.onSilentComplete != null) {
                viewModelScope.launch {
                    try {
                        block()
                    } catch (_: IOException) {
                        pending.onSilentComplete.invoke(false)
                    } catch (_: GeneralSecurityException) {
                        pending.onSilentComplete.invoke(false)
                    }
                }
            } else {
                replaceWork(block)
            }
        }
        launchCompletion {
            if (!pending.silent) {
                loginState.update { it.copy(submitting = true, statusText = "正在同步教务会话…") }
            }
            try {
                when (result) {
                    is SchoolAuthResult.Completed -> {
                        val outcome = repository.finishInteractiveLogin(
                            pending.username,
                            pending.password,
                            pending.remember,
                            result.url,
                            manual = pending.manual,
                            silent = pending.silent,
                        )
                        if (pending.silent) {
                            if (outcome is SchoolLoginOutcome.Success) {
                                profileDiagnosticLog.recordNote("auth", "silent webview relogin ok")
                                notifyAuthSessionRefreshed()
                                if (pending.onSilentComplete != null) {
                                    pending.onSilentComplete.invoke(true)
                                } else {
                                    refreshData(showResult = pending.showResultOnComplete)
                                }
                            } else {
                                profileDiagnosticLog.recordNote("auth", "silent webview finish failed")
                                pending.onSilentComplete?.invoke(false)
                                if (outcome is SchoolLoginOutcome.InvalidCredentials || outcome is SchoolLoginOutcome.AccountLocked) {
                                    val msg = when (outcome) {
                                        is SchoolLoginOutcome.InvalidCredentials -> outcome.message
                                        is SchoolLoginOutcome.AccountLocked -> outcome.message
                                        else -> "教务登录已过期，请重新登录"
                                    }
                                    repository.markAuthExpired(msg)
                                    if (pending.showResultOnComplete) {
                                        profileDiagnosticLog.record(ProfileDiagnosticLog.Event.AUTH_EXPIRED)
                                        report(msg)
                                    }
                                }
                            }
                        } else {
                            handleLogin(outcome)
                        }
                    }
                    SchoolAuthResult.Cancelled, is SchoolAuthResult.Failed -> {
                        if (pending.silent) {
                            repository.clearPendingSilentInteractive()
                            val reason = (result as? SchoolAuthResult.Failed)?.message ?: "cancelled/risk"
                            profileDiagnosticLog.recordNote("auth", "silent webview failed (cookies preserved)")
                            pending.onSilentComplete?.invoke(false)
                            val confirmedAuthFailure = result is SchoolAuthResult.Failed &&
                                Regex("密码错误|锁定|冻结").containsMatchIn(result.message)
                            if (confirmedAuthFailure) {
                                repository.markAuthExpired(reason)
                                if (pending.showResultOnComplete) {
                                    profileDiagnosticLog.record(ProfileDiagnosticLog.Event.AUTH_EXPIRED)
                                    report(reason)
                                }
                            }
                        } else {
                            repository.cancelInteractiveLogin()
                            val msg = when (result) {
                                SchoolAuthResult.Cancelled -> "已取消认证"
                                is SchoolAuthResult.Failed -> result.message.ifBlank { "自动认证失败，请重试" }
                                else -> "认证失败，请重试"
                            }
                            loginState.update { it.copy(error = msg) }
                        }
                    }
                }
            } catch (_: IOException) {
                if (!pending.silent) {
                    repository.cancelInteractiveLogin()
                    loginState.update { it.copy(error = "无法连接教务服务，请重试") }
                } else {
                    repository.clearPendingSilentInteractive()
                    pending.onSilentComplete?.invoke(false)
                }
            } catch (_: GeneralSecurityException) {
                if (!pending.silent) {
                    repository.cancelInteractiveLogin()
                    loginState.update { it.copy(error = "无法保存教务凭据，请重试") }
                } else {
                    repository.clearPendingSilentInteractive()
                    pending.onSilentComplete?.invoke(false)
                }
            } finally {
                if (!pending.silent) {
                    loginState.update { it.copy(submitting = false, statusText = null) }
                }
            }
        }
    }

    private suspend fun handleLogin(result: SchoolLoginOutcome) {
        when (result) {
            is SchoolLoginOutcome.Success -> {
                loginState.value = CampusLoginState()
                notifyAuthSessionRefreshed()
                refreshData()
            }
            is SchoolLoginOutcome.InvalidCredentials -> loginState.update { it.copy(error = result.message) }
            is SchoolLoginOutcome.AccountLocked -> loginState.update { it.copy(error = result.message) }
            is SchoolLoginOutcome.NetworkError -> loginState.update { it.copy(error = result.message) }
            is SchoolLoginOutcome.NeedsInteractiveAuth -> loginState.update { it.copy(error = result.reason) }
        }
    }

    fun logout(switchIdentity: Boolean = false) {
        if (login.value.visible || activity.value.changingAccount || activity.value.starting) return
        replaceWork {
            activityState.update { it.copy(changingAccount = true, message = null) }
            try {
                profileDiagnosticLog.clear()
                repository.logout()
                if (switchIdentity) loginState.value = CampusLoginState(visible = true)
            } finally {
                activityState.update { it.copy(changingAccount = false) }
            }
        }
    }

    fun setLiveCourseEnabled(enabled: Boolean) = updateSettings { repository.setLiveCourseEnabled(enabled) }
    fun setRemindLeadMinutes(minutes: Int) = updateSettings { repository.setRemindLeadMinutes(minutes) }
    fun setRouteMode(mode: RouteMode) = updateSettings { repository.setRouteMode(mode) }
    fun setThemeMode(mode: String) = updateSettings(requiresStableAccount = false) { preferences.setThemeMode(mode) }

    fun setHideFromRecents(enabled: Boolean) = push.setHideFromRecents(enabled)

    internal fun clearBusinessCache(clearStudy: suspend () -> Unit) =
        maintainLocalData("已清除本地业务缓存") {
            repository.clearBusinessCache()
            classroomRepository.clearCache()
            clearStudy()
        }

    internal fun logoutChaoxing(logoutStudy: suspend () -> Unit) =
        maintainLocalData("已退出学习通会话", logoutStudy)

    internal fun clearAllCredentials(clearStudy: suspend () -> Unit) =
        maintainLocalData("已清除教务与学习通登录凭据及会话") {
            try {
                profileDiagnosticLog.clear()
                repository.logout()
            } finally {
                clearStudy()
            }
        }

    private fun maintainLocalData(success: String, operation: suspend () -> Unit) {
        if (login.value.visible || activity.value.starting || activity.value.changingAccount || webAuth.value != null) return
        activityState.update { it.copy(changingAccount = true, message = null) }
        replaceWork {
            try {
                operation()
                report(success)
            } finally {
                activityState.update { it.copy(changingAccount = false) }
            }
        }
    }

    fun setAutoCheckUpdates(enabled: Boolean) =
        updateSettings(requiresStableAccount = false) { preferences.setAutoCheckUpdates(enabled) }

    fun setIncludeBetaUpdates(enabled: Boolean) =
        updateSettings(requiresStableAccount = false) { preferences.setIncludeBetaUpdates(enabled) }

    fun checkAppUpdate() = checkAppUpdate(automatic = false)

    internal fun checkStartupUpdate() = checkAppUpdate(automatic = true)

    internal fun checkForegroundUpdate() = checkAppUpdate(automatic = true)

    private var lastAutoCheckElapsedMs = 0L
    private var dismissedPromptVersionCode: Int? = null
    private var preloadJob: Job? = null
    private var preloadingVersionCode: Int? = null

    internal fun dismissUpdatePrompt(ignoreVersion: Boolean = false) {
        val current = updateState.value.available
        if (current?.forceUpdate == true) return
        if (current != null) {
            dismissedPromptVersionCode = current.versionCode
            if (ignoreVersion) {
                updater.setIgnoredVersionCode(current.versionCode)
            }
        }
        updateState.update { it.copy(promptVisible = false) }
    }

    private fun startWifiPreloadIfEligible(manifest: UpdateManifest) {
        if (preloadJob?.isActive == true && preloadingVersionCode == manifest.versionCode) return
        if (!updater.isUnmeteredWifi()) return
        preloadingVersionCode = manifest.versionCode
        preloadJob = viewModelScope.launch {
            updateState.update { current ->
                if (current.available == manifest && !current.readyToInstall) {
                    current.copy(preloading = true)
                } else current
            }
            val result = updater.preloadApkOnWifiIfNeeded(manifest)
            val ready = result?.isSuccess == true
            updateState.update { current ->
                if (current.available == manifest) {
                    current.copy(
                        preloading = false,
                        readyToInstall = current.readyToInstall || ready,
                    )
                } else current
            }
        }
    }

    private fun checkAppUpdate(automatic: Boolean) {
        if (updateState.value.checking || updateState.value.installing) return
        val nowElapsed = android.os.SystemClock.elapsedRealtime()
        if (automatic && lastAutoCheckElapsedMs > 0L && nowElapsed - lastAutoCheckElapsedMs < AUTO_UPDATE_COOLDOWN_MS) {
            return
        }
        if (automatic) lastAutoCheckElapsedMs = nowElapsed
        updateState.update { it.copy(checking = true, message = if (automatic) it.message else null) }
        viewModelScope.launch {
            val config = preferences.settings.first()
            if (automatic && !config.autoCheckUpdates) {
                updateState.update { it.copy(checking = false) }
                return@launch
            }
            when (val res = updater.checkUpdate(config.includeBetaUpdates)) {
                is UpdateCheckResult.Available -> {
                    val cachedReady = updater.findVerifiedCachedApk(res.manifest) != null
                    val alreadyPreloadingSame = preloadJob?.isActive == true &&
                        preloadingVersionCode == res.manifest.versionCode
                    val ignoredCode = updater.readIgnoredVersionCode()
                    val shouldShowPrompt = !automatic || shouldAutoShowUpdatePrompt(
                        availableVersionCode = res.manifest.versionCode,
                        ignoredVersionCode = ignoredCode,
                        dismissedInSession = dismissedPromptVersionCode == res.manifest.versionCode,
                        forceUpdate = res.manifest.forceUpdate,
                    )
                    updateState.value = ProfileUpdateState(
                        stable = res.stable,
                        available = res.manifest,
                        beta = res.isBeta,
                        preloading = !cachedReady && alreadyPreloadingSame,
                        readyToInstall = cachedReady,
                        promptVisible = (automatic && shouldShowPrompt) || res.manifest.forceUpdate,
                    )
                    if (!cachedReady && config.autoCheckUpdates) {
                        startWifiPreloadIfEligible(res.manifest)
                    }
                }
                is UpdateCheckResult.UpToDate -> {
                    updater.cleanupOutdatedCachedApks(BuildConfig.VERSION_CODE)
                    val channelWord = "远端正式版"
                    updateState.value = ProfileUpdateState(
                        stable = res.stable,
                        message = res.stable?.let { "当前本地 v${BuildConfig.VERSION_NAME}（$channelWord v${it.versionName}），已是最新" }
                            ?: "当前本地 v${BuildConfig.VERSION_NAME}，已是最新。",
                    )
                }
                is UpdateCheckResult.Failure -> updateState.update {
                    it.copy(
                        checking = false,
                        message = if (automatic) it.message else res.detail,
                    )
                }
            }
        }
    }

    internal fun installUpdate(manifest: UpdateManifest) {
        val current = updateState.value
        if (current.checking || current.installing || current.available != manifest) return
        val startFromCache = current.readyToInstall
        updateState.update {
            it.copy(
                installing = true,
                preloading = false,
                downloadProgress = if (startFromCache) 100 else 0,
                message = if (startFromCache) "正在校验本地安装包…" else "正在下载并校验安装包…",
            )
        }
        viewModelScope.launch {
            val result = updater.downloadAndVerifyApk(manifest) { pct ->
                updateState.update { it.copy(downloadProgress = pct) }
            }
            var verifiedOnDisk = startFromCache
            val message = result.fold(
                onSuccess = { file ->
                    verifiedOnDisk = true
                    if (updater.installApk(file)) {
                        "已打开系统安装器"
                    } else {
                        "请在系统设置中允许安装未知应用后，返回再次点击「立即安装」"
                    }
                },
                onFailure = { "下载更新失败：${it.message ?: "请稍后重试"}" },
            )
            updateState.update {
                it.copy(
                    installing = false,
                    preloading = false,
                    readyToInstall = verifiedOnDisk,
                    downloadProgress = null,
                    message = message,
                )
            }
        }
    }

    private companion object {
        const val AUTO_UPDATE_COOLDOWN_MS = 10L * 60_000L
    }

    fun testAlarm() = report(when (push.scheduleDelayedTest().delivery) {
        AlarmDelivery.EXACT -> "已安排 10 秒精确闹钟"
        AlarmDelivery.INEXACT -> "已安排测试闹钟，系统可能延后送达"
        AlarmDelivery.UNAVAILABLE -> "无法安排闹钟，请检查通知权限"
    })

    fun previewLiveCourse() = report(when (push.startLivePreview()) {
        LivePreviewResult.FOREGROUND_REQUESTED -> "已启动课程实况预览"
        LivePreviewResult.NOTIFICATION_FALLBACK -> "已通过普通通知显示实况预览"
        LivePreviewResult.UNAVAILABLE -> "无法启动实况预览，请检查通知权限"
    })

    fun consumeRoute() = push.consumePendingRoute()
    fun clearMessage() = activityState.update { it.copy(message = null) }

    fun setAccentPalette(accent: AccentPaletteMode) =
        updateSettings(requiresStableAccount = false) { preferences.setAccentPalette(accent) }

    fun setUiStyle(style: cn.edu.haust.campusassistant.core.designsystem.UiStyle) =
        updateSettings(requiresStableAccount = false) { preferences.setUiStyle(style) }

    fun setVisualEffectMode(mode: cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode) =
        updateSettings(requiresStableAccount = false) { preferences.setVisualEffectMode(mode.key) }

    fun setSideRailPosition(pos: cn.edu.haust.campusassistant.core.designsystem.SideRailPosition) =
        updateSettings(requiresStableAccount = false) { preferences.setSideRailPosition(pos) }

    fun setSelectedCampus(campus: cn.edu.haust.scraper.campusmap.MapCampusId) =
        updateSettings(requiresStableAccount = false) {
            preferences.setSelectedCampus(if (campus == cn.edu.haust.scraper.campusmap.MapCampusId.KAIYUAN) "kaiyuan" else "xiyuan")
        }

    fun toggleSelectedCampus() {
        val next = if (selectedCampus.value == cn.edu.haust.scraper.campusmap.MapCampusId.XIYUAN) {
            cn.edu.haust.scraper.campusmap.MapCampusId.KAIYUAN
        } else {
            cn.edu.haust.scraper.campusmap.MapCampusId.XIYUAN
        }
        setSelectedCampus(next)
    }

    fun setOnboardingCompleted(completed: Boolean) =
        updateSettings(requiresStableAccount = false) { preferences.setOnboardingCompleted(completed) }

    fun syncPublicElectiveSelectionsInBackground(force: Boolean = false) {
        if (data.value.username.isBlank() || data.value.authExpired) return
        viewModelScope.launch {
            runCatching { EamsElectivesClient.syncPublicElectiveSelectionsInMemory(force = force) }
        }
    }
    fun setHomePinnedToolIds(ids: List<String>) =
        updateSettings(requiresStableAccount = false) { preferences.setHomePinnedToolIds(ids) }

    fun setHomeWidgetsRaw(raw: String) =
        updateSettings(requiresStableAccount = false) { preferences.setHomeWidgetsRaw(raw) }

    private suspend fun refreshData(showResult: Boolean = false) {
        activityState.update { it.copy(refreshing = true, message = null) }
        try {
            repository.refresh()
            if (repository.hasPendingSilentInteractive()) {
                profileDiagnosticLog.recordNote("auth", "refresh silent relogin switching to webview")
                handleSilentAttempt(repository.trySilentAutoLogin(), showResultOnComplete = showResult)
                return
            }
            if (!data.value.authExpired && data.value.username.isNotBlank()) {
                syncPublicElectiveSelectionsInBackground(force = false)
            }
            if (showResult) {
                val snapshot = data.value
                val trusted = setOf(DataTrustLevel.TRUSTED_EMPTY, DataTrustLevel.TRUSTED_LIVE)
                val (message, event) = when {
                    snapshot.authExpired -> "教务登录已过期，请重新登录" to ProfileDiagnosticLog.Event.AUTH_EXPIRED
                    snapshot.courses.trust in trusted && snapshot.exams.trust in trusted ->
                        "课表与考试已同步" to ProfileDiagnosticLog.Event.SYNC_COMPLETE
                    else -> "课表或考试同步未完成，请稍后重试" to ProfileDiagnosticLog.Event.SYNC_INCOMPLETE
                }
                profileDiagnosticLog.record(event)
                report(message)
            }
        } finally {
            activityState.update { it.copy(refreshing = false) }
        }
    }

    private fun updateSettings(requiresStableAccount: Boolean = true, action: suspend () -> Unit) {
        if (requiresStableAccount && (activity.value.changingAccount || activity.value.starting)) return
        viewModelScope.launch {
            try {
                action()
            } catch (_: IOException) {
                report("无法保存设置，请重试")
            }
        }
    }

    private fun runWork(action: suspend () -> Unit) {
        if (work?.isActive == true) return
        replaceWork(action)
    }

    private fun replaceWork(action: suspend () -> Unit) {
        val previous = work
        work = viewModelScope.launch {
            previous?.cancelAndJoin()
            try {
                action()
            } catch (_: IOException) {
                report("无法读取或保存教务数据，请重试")
            } catch (_: GeneralSecurityException) {
                report("无法读取或清除教务凭据，请重试")
            } catch (_: android.database.sqlite.SQLiteException) {
                report("无法读取或保存本地教务数据，请重试")
            }
        }
    }

    private fun report(message: String) = activityState.update { it.copy(message = message) }

    override fun onCleared() {
        repository.silentWebViewRecover = null
        interactive = null
        super.onCleared()
    }
}
