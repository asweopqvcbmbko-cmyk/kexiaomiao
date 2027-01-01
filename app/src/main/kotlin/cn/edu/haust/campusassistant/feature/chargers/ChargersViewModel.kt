package cn.edu.haust.campusassistant.feature.chargers

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cn.edu.haust.campusassistant.core.push.NativePushManager
import cn.edu.haust.campusassistant.core.push.PushContract
import cn.edu.haust.campusassistant.core.push.PushReminder
import cn.edu.haust.campusassistant.data.ChargeAdStage
import cn.edu.haust.campusassistant.data.ChargeAdVisit
import cn.edu.haust.campusassistant.data.ChargeTrackEventName
import cn.edu.haust.campusassistant.data.ChargerAnnouncement
import cn.edu.haust.campusassistant.data.ChargerRepository
import cn.edu.haust.campusassistant.data.ChargerSnapshot
import cn.edu.haust.scraper.chargers.ChargerAppConfig
import cn.edu.haust.scraper.chargers.ChargerCore
import cn.edu.haust.scraper.chargers.ChargerSiteDetailResponse
import cn.edu.haust.scraper.chargers.ChargerSiteRow
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

sealed interface ChargeGuideModal {
    data object SubscribeBg : ChargeGuideModal
    data class SubscribePort(val row: ChargerSiteRow, val stationId: String, val connectorId: String) : ChargeGuideModal
    data object LivePermission : ChargeGuideModal
    data object LivePromoted : ChargeGuideModal
}

data class ChargeWatchRemoval(val row: ChargerSiteRow, val stationId: String? = null, val connectorId: String? = null)

data class ChargersUiState(
    val snapshot: ChargerSnapshot = ChargerSnapshot(),
    val announcements: List<ChargerAnnouncement> = emptyList(),
    val appConfig: ChargerAppConfig? = null,
    val refreshing: Boolean = false,
    val refreshSucceeded: Boolean = false,
    val favorites: Set<String> = emptySet(),
    val selectedSite: ChargerSiteRow? = null,
    val siteDetail: ChargerSiteDetailResponse? = null,
    val siteDetailLoading: Boolean = false,
    val siteDetailError: String? = null,
    val watched: Set<String> = emptySet(),
    val watchBusyKey: String? = null,
    val hasUserLocation: Boolean = false,
    val locating: Boolean = false,
    val message: String? = null,
    val guideModal: ChargeGuideModal? = null,
    val watchRemoval: ChargeWatchRemoval? = null,
)

@HiltViewModel
class ChargersViewModel @Inject constructor(
    private val repository: ChargerRepository,
    private val push: NativePushManager,
) : ViewModel() {
    private val _uiState = MutableStateFlow(
        ChargersUiState(
            snapshot = repository.snapshot.value,
            announcements = repository.announcements.value,
            appConfig = repository.appConfig.value,
            favorites = repository.favorites.value,
        ),
    )
    val uiState = _uiState.asStateFlow()
    private val watchLock = Mutex()
    private var detailJob: Job? = null
    private var refreshFeedbackJob: Job? = null
    @Volatile private var userLat: Double? = null
    @Volatile private var userLng: Double? = null

    init {
        viewModelScope.launch {
            repository.snapshot.collect { snap ->
                _uiState.update { it.copy(snapshot = snap) }
            }
        }
        viewModelScope.launch {
            repository.favorites.collect { favs ->
                _uiState.update { it.copy(favorites = favs) }
            }
        }
        viewModelScope.launch {
            repository.announcements.collect { items ->
                _uiState.update { it.copy(announcements = items) }
            }
        }
        viewModelScope.launch {
            repository.appConfig.collect { cfg ->
                _uiState.update { it.copy(appConfig = cfg) }
            }
        }
        refresh(poll = false)
        viewModelScope.launch { repository.fetchAppConfig() }
    }

    fun refresh(poll: Boolean = false, userInitiated: Boolean = false) {
        if (_uiState.value.refreshing) return
        refreshFeedbackJob?.cancel()
        _uiState.update { it.copy(refreshing = true, refreshSucceeded = false) }
        viewModelScope.launch {
            val snap = repository.fetchStations(userLat = userLat, userLng = userLng, poll = poll)
            val success = userInitiated && snap.error == null && !snap.stale && !snap.localCache
            _uiState.update { it.copy(refreshing = false, refreshSucceeded = success, snapshot = snap) }
            if (success) {
                refreshFeedbackJob = viewModelScope.launch {
                    kotlinx.coroutines.delay(1600L)
                    _uiState.update { it.copy(refreshSucceeded = false) }
                }
            }
            if (!poll) repository.fetchAppConfig()
        }
    }

    fun setLocating(locating: Boolean) {
        _uiState.update { it.copy(locating = locating) }
    }

    fun recomputeDistances(lat: Double, lng: Double) {
        userLat = lat
        userLng = lng
        val updated = repository.recomputeDistances(lat, lng)
        _uiState.update { it.copy(snapshot = updated, hasUserLocation = true, locating = false) }
    }

    fun toggleFavorite(key: String) = repository.toggleFavorite(key)

    fun showGuide(modal: ChargeGuideModal) {
        _uiState.update { it.copy(guideModal = modal) }
    }

    fun clearGuide() {
        _uiState.update { it.copy(guideModal = null) }
    }

    fun toggleWatch(row: ChargerSiteRow) = updateStationWatch(row)

    private fun updateStationWatch(row: ChargerSiteRow, restore: Boolean = false) = runWatchUpdate(
        targetKey = row.key,
        onEnabledGuide = if (restore) null else ({ ChargeGuideModal.SubscribeBg }),
        removal = ChargeWatchRemoval(row),
    ) { current ->
        val enable = restore || row.key !in current
        val saved = repository.setStationWatch(row, enable).getOrThrow()
        Triple(row.key, enable, saved)
    }

    fun togglePortWatch(row: ChargerSiteRow, stationId: String, connectorId: String) = updatePortWatch(row, stationId, connectorId)

    private fun updatePortWatch(row: ChargerSiteRow, stationId: String, connectorId: String, restore: Boolean = false) {
        val portKey = ChargerCore.notifyPortKeyOf(row.provider, stationId, connectorId)
        if (portKey.isBlank()) return
        runWatchUpdate(
            targetKey = portKey,
            onEnabledGuide = if (restore) null else ({ ChargeGuideModal.SubscribePort(row, stationId, connectorId) }),
            removal = ChargeWatchRemoval(row, stationId, connectorId),
        ) { current ->
            val enable = restore || portKey !in current
            val saved = repository.setPortWatch(row, stationId, connectorId, enable).getOrThrow()
            Triple(portKey, enable, saved)
        }
    }

    fun settleWatchRemoval(removal: ChargeWatchRemoval, restore: Boolean) {
        if (_uiState.value.watchRemoval !== removal) return
        _uiState.update { it.copy(watchRemoval = null) }
        if (!restore) return
        val (row, station, connector) = removal
        if (station != null && connector != null) updatePortWatch(row, station, connector, restore = true)
        else updateStationWatch(row, restore = true)
    }

    private fun runWatchUpdate(
        targetKey: String,
        onEnabledGuide: (() -> ChargeGuideModal)? = null,
        removal: ChargeWatchRemoval,
        action: suspend (Set<String>) -> Triple<String, Boolean, Set<String>>,
    ) {
        if (_uiState.value.watchBusyKey != null) return
        _uiState.update { it.copy(watchBusyKey = targetKey, message = null, watchRemoval = null) }
        viewModelScope.launch {
            try {
                watchLock.withLock {
                    repository.watchedStationKeys().mapCatching { current ->
                        val (key, enable, saved) = action(current)
                        val granted = push.status().notificationPermissionGranted && push.status().notificationsEnabled
                        _uiState.update {
                            it.copy(
                                watched = saved,
                                watchRemoval = removal.takeIf { !enable && key !in saved },
                                guideModal = if (enable && (key in saved) && onEnabledGuide != null) {
                                    if (!granted && !key.startsWith("port:")) ChargeGuideModal.LivePermission
                                    else onEnabledGuide()
                                } else {
                                    it.guideModal
                                },
                            )
                        }
                        when {
                            (key in saved) != enable -> "提醒状态未同步，请稍后重试"
                            enable && granted -> "已订阅空位提醒"
                            enable -> "已订阅，请开启系统通知权限以接收提醒"
                            key.startsWith("port:") -> "已关闭该插口提醒"
                            else -> "已关闭该站点提醒"
                        }
                    }.onSuccess { message ->
                        _uiState.update { if (it.watchRemoval == null) it.copy(message = message) else it }
                    }.onFailure { failure ->
                        if (failure is CancellationException) throw failure
                        _uiState.update { it.copy(message = failure.message ?: "提醒订阅失败") }
                    }
                }
            } finally {
                _uiState.update { it.copy(watchBusyKey = null) }
            }
        }
    }

    suspend fun recordAdVisit(
        announcement: ChargerAnnouncement,
        stage: ChargeAdStage,
        visitId: String,
    ): String? {
        val campaignId = announcement.campaignId ?: return null
        val slot = announcement.adSlot ?: return null
        return repository.recordAdVisit(ChargeAdVisit(campaignId, slot, visitId, stage)).getOrNull()
    }

    fun track(
        name: ChargeTrackEventName,
        page: String? = null,
        campus: String? = null,
        provider: String? = null,
        stationId: String? = null,
        kind: String? = null,
        status: String? = null,
        resultCount: Int? = null,
    ) {
        repository.tracker.track(
            name = name,
            page = page,
            campus = campus,
            provider = provider,
            stationId = stationId,
            kind = kind,
            status = status,
            resultCount = resultCount,
        )
    }

    fun refreshWatched() {
        viewModelScope.launch {
            repository.watchedStationKeys().onSuccess { keys ->
                _uiState.update { it.copy(watched = keys) }
            }
        }
    }

    suspend fun pollWatches() = watchLock.withLock {
        repository.watchedStationKeys().onSuccess { keys ->
            _uiState.update { it.copy(watched = keys) }
        }
        try {
            val events = repository.pendingWatchEvents().take(100)
            val delivered = events.filter { event ->
                push.notifyNow(
                    PushReminder(
                        id = ("charger-watch:" + event.id).hashCode(),
                        triggerAt = System.currentTimeMillis(),
                        channel = PushContract.CHANNEL_CHARGERS,
                        title = event.title,
                        body = event.body,
                        route = "chargers",
                    ),
                )
            }
            repository.acknowledgeWatchEvents(delivered.map { it.id })
        } catch (_: java.io.IOException) {
            // Pending reminders will be retried at the next foreground poll.
        } catch (_: kotlinx.serialization.SerializationException) {
            // Keep the last confirmed subscription state if the response is unreadable.
        }
    }

    fun clearMessage() {
        _uiState.update { it.copy(message = null) }
    }

    fun openSiteDetail(row: ChargerSiteRow) {
        detailJob?.cancel()
        _uiState.update {
            it.copy(
                selectedSite = row,
                siteDetail = null,
                siteDetailLoading = true,
                siteDetailError = null,
            )
        }
        detailJob = viewModelScope.launch {
            repository.fetchSiteDetail(row.rawName, row.provider)
                .onSuccess { detail ->
                    _uiState.update { it.copy(siteDetail = detail, siteDetailLoading = false) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            siteDetailLoading = false,
                            siteDetailError = err.message ?: "无法读取站点插口明细",
                        )
                    }
                }
        }
    }

    fun refreshSiteDetail() {
        val row = _uiState.value.selectedSite ?: return
        detailJob?.cancel()
        val keepExisting = _uiState.value.siteDetail != null
        _uiState.update {
            it.copy(
                siteDetailLoading = !keepExisting,
                siteDetailError = null,
            )
        }
        detailJob = viewModelScope.launch {
            repository.fetchSiteDetail(row.rawName, row.provider)
                .onSuccess { detail ->
                    _uiState.update { it.copy(siteDetail = detail, siteDetailLoading = false, siteDetailError = null) }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            siteDetailLoading = false,
                            siteDetailError = if (keepExisting) null else (err.message ?: "无法读取站点插口明细"),
                            message = if (keepExisting) (err.message ?: "刷新失败，已保留上次数据") else null,
                        )
                    }
                }
        }
    }

    fun closeSiteDetail() {
        detailJob?.cancel()
        _uiState.update { it.copy(selectedSite = null, siteDetail = null, siteDetailLoading = false, siteDetailError = null) }
    }
}
