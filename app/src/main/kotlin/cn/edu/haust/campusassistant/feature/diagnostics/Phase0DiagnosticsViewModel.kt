package cn.edu.haust.campusassistant.feature.diagnostics

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cn.edu.haust.campusassistant.core.network.CampusService
import cn.edu.haust.campusassistant.core.network.CredentialsStore
import cn.edu.haust.campusassistant.core.network.HttpOutcome
import cn.edu.haust.campusassistant.core.network.LegacyCredentialsStatus
import cn.edu.haust.campusassistant.core.network.SchoolAuthResult
import cn.edu.haust.campusassistant.core.network.SchoolAuthWebViewController
import cn.edu.haust.campusassistant.core.network.SchoolHttpClient
import cn.edu.haust.campusassistant.core.network.SyncedCookieJar
import cn.edu.haust.campusassistant.core.network.WebVpnRouter
import cn.edu.haust.campusassistant.core.push.AlarmDelivery
import cn.edu.haust.campusassistant.core.push.LivePreviewResult
import cn.edu.haust.campusassistant.core.push.NativePushManager
import cn.edu.haust.campusassistant.core.push.NativePushStatus
import cn.edu.haust.campusassistant.core.push.PushSettings
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class Phase0DiagnosticsUiState(
    val credentials: LegacyCredentialsStatus? = null,
    val pushStatus: NativePushStatus? = null,
    val lastActionMessage: String = "等待自检操作",
    val httpProbeMessage: String = "未探测",
    val authProbeMessage: String = "未启动",
    val showAuthWebView: Boolean = false,
)

@HiltViewModel
class Phase0DiagnosticsViewModel @Inject constructor(
    private val credentialsStore: CredentialsStore,
    private val pushManager: NativePushManager,
    private val httpClient: SchoolHttpClient,
    val router: WebVpnRouter,
    val cookieJar: SyncedCookieJar,
) : ViewModel() {
    val authWebViewController = SchoolAuthWebViewController(router, cookieJar)

    private val _uiState = MutableStateFlow(Phase0DiagnosticsUiState())
    val uiState: StateFlow<Phase0DiagnosticsUiState> = _uiState.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        val pushStatus = pushManager.status()
        _uiState.update { it.copy(pushStatus = pushStatus) }
        viewModelScope.launch {
            val credentials = withContext(Dispatchers.IO) { credentialsStore.inspectLegacyStatus() }
            _uiState.update { it.copy(credentials = credentials) }
        }
    }

    fun scheduleDelayedAlarmTest() {
        val result = pushManager.scheduleDelayedTest()
        val msg = when (result.delivery) {
            AlarmDelivery.EXACT -> "已排程 10 秒强唤醒精确闹钟（setAlarmClock）"
            AlarmDelivery.INEXACT -> "已排程 10 秒普通闹钟（建议开启精确闹钟权限）"
            AlarmDelivery.UNAVAILABLE -> "通知权限或渠道未开启，无法排程"
        }
        _uiState.update { it.copy(lastActionMessage = msg, pushStatus = pushManager.status()) }
    }

    fun startLivePreview() {
        val msg = when (pushManager.startLivePreview()) {
            LivePreviewResult.FOREGROUND_REQUESTED -> "课程实况预览已启动（前台服务，60 秒自动结束）"
            LivePreviewResult.NOTIFICATION_FALLBACK -> "课程实况预览已降级为普通通知"
            LivePreviewResult.UNAVAILABLE -> "通知未开启，无法启动实况预览"
        }
        _uiState.update { it.copy(lastActionMessage = msg, pushStatus = pushManager.status()) }
    }

    fun toggleHideFromRecents() {
        val next = !pushManager.hideFromRecents
        pushManager.setHideFromRecents(next)
        _uiState.update {
            it.copy(
                lastActionMessage = if (next) "已开启隐藏最近任务卡片" else "已关闭隐藏最近任务卡片",
                pushStatus = pushManager.status(),
            )
        }
    }

    fun openSettings(destination: PushSettings) {
        val opened = pushManager.openSettings(destination)
        if (!opened) {
            _uiState.update { it.copy(lastActionMessage = "未能打开系统设置页：$destination") }
        }
    }

    fun probeCampusNetwork() {
        _uiState.update { it.copy(httpProbeMessage = "正在探测校内直连 / WebVPN 路由…") }
        viewModelScope.launch {
            val outcome = httpClient.fetchWithAutoRoute(CampusService.JWC, "/tzgg.htm")
            val summary = when (outcome) {
                is HttpOutcome.Success -> "连通成功（HTTP ${outcome.statusCode}，${outcome.finalUrl.substringAfter("://").substringBefore('/')}，${outcome.body.length} 字符）"
                is HttpOutcome.AuthRequired -> "需要统一认证（HTTP ${outcome.statusCode} -> ${outcome.loginUrl.substringAfter("://").substringBefore('/')}）"
                is HttpOutcome.NetworkError -> "网络不可达"
            }
            _uiState.update { it.copy(httpProbeMessage = summary) }
        }
    }

    fun openAuthWebViewProbe() {
        _uiState.update { it.copy(showAuthWebView = true, authProbeMessage = "正在打开按需认证 WebView…") }
    }

    fun onAuthWebViewResult(result: SchoolAuthResult) {
        val msg = when (result) {
            is SchoolAuthResult.Completed -> "认证完成并已同步 Cookie、销毁 WebView"
            SchoolAuthResult.Cancelled -> "已取消认证并立即销毁 WebView"
            is SchoolAuthResult.Failed -> "认证失败并已销毁 WebView"
        }
        _uiState.update { it.copy(showAuthWebView = false, authProbeMessage = msg) }
    }
}
