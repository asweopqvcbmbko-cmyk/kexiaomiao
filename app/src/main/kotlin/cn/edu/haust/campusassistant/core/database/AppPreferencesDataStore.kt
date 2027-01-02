package cn.edu.haust.campusassistant.core.database

import android.content.Context
import androidx.datastore.core.DataMigration
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import cn.edu.haust.campusassistant.BuildConfig
import cn.edu.haust.campusassistant.core.designsystem.AccentPaletteMode
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.push.jsonArray
import cn.edu.haust.campusassistant.core.push.objects
import cn.edu.haust.campusassistant.core.push.pushPreferences
import dagger.hilt.android.qualifiers.ApplicationContext
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

private val subscribedCollegeIdsKey = stringPreferencesKey("subscribed_college_ids")

private val Context.appSettingsDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "kexiaomiao_app_settings",
    produceMigrations = { context -> listOf(NoticeCollegeSubscriptionMigration(context)) },
)

private class NoticeCollegeSubscriptionMigration(private val context: Context) : DataMigration<Preferences> {
    override suspend fun shouldMigrate(currentData: Preferences): Boolean = currentData[subscribedCollegeIdsKey] == null

    override suspend fun migrate(currentData: Preferences): Preferences = currentData.toMutablePreferences().apply {
        // The legacy digest keeps a native copy of the college selection.
        this[subscribedCollegeIdsKey] = context.pushPreferences().jsonArray("notice_digest_colleges_json")?.objects()
            ?.map { it.optString("id").trim() }?.filter(String::isNotBlank)?.distinct()?.joinToString(",").orEmpty()
    }

    override suspend fun cleanUp() = Unit
}

@Serializable
data class ElectricityBalanceCache(val yuan: Double?, val kwh: Double?)

data class AppSettings(
    val activeUsername: String = "",
    val rememberPassword: Boolean = true,
    val termStartDateIso: String = "2026-08-31",
    val remindLeadMinutes: Int = 15,
    val liveCourseEnabled: Boolean = true,
    val routeMode: String = "AUTO",
    val subscribedCollegeIds: Set<String> = emptySet(),
    val dormRoomJson: String = "",
    val airconRoomJson: String = "",
    val dormBalance: ElectricityBalanceCache? = null,
    val airconBalance: ElectricityBalanceCache? = null,
    val autoCheckUpdates: Boolean = true,
    val includeBetaUpdates: Boolean = false,
    val homePinnedToolIds: List<String> = emptyList(),
    val homeWidgetsRaw: String = "",
    val subscribedNoticeKeywords: Set<String> = emptySet(),
)

enum class LaunchGuide { ONBOARDING, PERMISSIONS, DONE }

internal fun launchGuideFor(onboardingDone: Boolean, permissionsSeen: Boolean): LaunchGuide = when {
    !onboardingDone -> LaunchGuide.ONBOARDING
    !permissionsSeen -> LaunchGuide.PERMISSIONS
    else -> LaunchGuide.DONE
}

@Singleton
class AppPreferencesDataStore @Inject constructor(
    @ApplicationContext private val context: Context,
) {
    private val themeModeKey = stringPreferencesKey("theme_mode")
    private val visualEffectModeKey = stringPreferencesKey("visual_effect_mode")
    private val accentPaletteKey = stringPreferencesKey("accent_palette_mode")
    private val uiStyleKey = stringPreferencesKey("ui_style_v1")
    private val sideRailPositionKey = stringPreferencesKey("tablet_side_rail_pos_v1")
    private val selectedCampusKey = stringPreferencesKey("selected_campus_id")
    private val permissionGuideSeenKey = booleanPreferencesKey("permission_guide_seen_v1")
    private val onboardingCompletedKey = booleanPreferencesKey("onboarding_completed_v1")
    private val activeUsernameKey = stringPreferencesKey("active_username")
    private val rememberPasswordKey = booleanPreferencesKey("remember_password")
    private val termStartDateIsoKey = stringPreferencesKey("term_start_date_iso")
    private val remindLeadMinutesKey = intPreferencesKey("remind_lead_minutes")
    private val liveCourseEnabledKey = booleanPreferencesKey("live_course_enabled")
    private val routeModeKey = stringPreferencesKey("route_mode")
    private val casDeviceIdKey = stringPreferencesKey("cas_device_id")
    private val dormRoomJsonKey = stringPreferencesKey("dorm_room_json")
    private val airconRoomJsonKey = stringPreferencesKey("aircon_room_json")
    private val dormBalanceKey = stringPreferencesKey("dorm_balance")
    private val airconBalanceKey = stringPreferencesKey("aircon_balance")
    private val autoCheckUpdatesKey = booleanPreferencesKey("auto_check_updates")
    private val includeBetaUpdatesKey = booleanPreferencesKey("include_beta_updates")
    private val homePinnedToolIdsKey = stringPreferencesKey("home_pinned_tools_v1")
    private val homeWidgetsKey = stringPreferencesKey("home_widgets_v1")
    private val subscribedNoticeKeywordsKey = stringPreferencesKey("subscribed_notice_keywords_v1")
    private val defaults = AppSettings()
    private val routeModes = setOf("AUTO", "DIRECT", "WEBVPN")
    private val visualEffectModes = setOf("liquid", "glow", "low_power")
    private val campusIds = setOf("xiyuan", "kaiyuan")

    val themeMode: Flow<String> = context.appSettingsDataStore.data.map { prefs ->
        prefs[themeModeKey] ?: "system"
    }

    val visualEffectMode: Flow<String> = context.appSettingsDataStore.data.map { prefs ->
        val explicit = prefs[visualEffectModeKey]?.takeIf { it in visualEffectModes }
        if (explicit != null) {
            explicit
        } else {
            val tier = cn.edu.haust.campusassistant.core.designsystem.detectDevicePerformanceTier(context)
            if (tier == cn.edu.haust.campusassistant.core.designsystem.DevicePerformanceTier.LOW_END) {
                "low_power"
            } else {
                "liquid"
            }
        }
    }

    val accentPalette = context.appSettingsDataStore.data.map { prefs ->
        AccentPaletteMode.fromKey(prefs[accentPaletteKey])
    }

    suspend fun setAccentPalette(accent: AccentPaletteMode) {
        context.appSettingsDataStore.edit { it[accentPaletteKey] = accent.key }
    }

    private val uiStyleSyncPrefs by lazy {
        context.getSharedPreferences("kxm_ui_style_sync_v1", Context.MODE_PRIVATE)
    }

    fun readCachedUiStyle(): UiStyle = UiStyle.fromKey(uiStyleSyncPrefs.getString(uiStyleKey.name, null))

    private fun mirrorUiStyle(key: String?) {
        if (uiStyleSyncPrefs.getString(uiStyleKey.name, null) != key) {
            // A null value also removes any stale mirror when no style was selected.
            uiStyleSyncPrefs.edit().putString(uiStyleKey.name, key).apply()
        }
    }

    val uiStyle: Flow<String> = context.appSettingsDataStore.data.map { prefs ->
        val raw = prefs[uiStyleKey]
        val resolved = UiStyle.fromKey(raw)
        mirrorUiStyle(if (raw == null) null else resolved.key)
        resolved.key
    }

    val sideRailPosition: Flow<String> = context.appSettingsDataStore.data.map { prefs ->
        cn.edu.haust.campusassistant.core.designsystem.SideRailPosition.fromKey(prefs[sideRailPositionKey]).key
    }

    suspend fun setUiStyle(style: UiStyle) {
        context.appSettingsDataStore.edit { prefs -> prefs[uiStyleKey] = style.key }
        mirrorUiStyle(style.key)
    }


    val selectedCampus: Flow<String> = context.appSettingsDataStore.data.map { prefs ->
        prefs[selectedCampusKey]?.takeIf { it in campusIds } ?: "kaiyuan"
    }

    // Read both flags from one snapshot so a new install never shows the upgrade dialog.
    val launchGuide: Flow<LaunchGuide> = context.appSettingsDataStore.data.map { prefs ->
        launchGuideFor(prefs[onboardingCompletedKey] == true, prefs[permissionGuideSeenKey] == true)
    }

    suspend fun setThemeMode(mode: String) {
        context.appSettingsDataStore.edit { prefs ->
            prefs[themeModeKey] = mode
        }
    }

    suspend fun setVisualEffectMode(mode: String) {
        val safe = if (mode in visualEffectModes) mode else "liquid"
        context.appSettingsDataStore.edit { prefs ->
            prefs[visualEffectModeKey] = safe
        }
    }

    suspend fun setSideRailPosition(pos: cn.edu.haust.campusassistant.core.designsystem.SideRailPosition) {
        context.appSettingsDataStore.edit { prefs ->
            prefs[sideRailPositionKey] = pos.key
        }
    }

    suspend fun setSelectedCampus(campus: String) {
        val safe = if (campus in campusIds) campus else "xiyuan"
        context.appSettingsDataStore.edit { prefs ->
            prefs[selectedCampusKey] = safe
        }
    }

    suspend fun setOnboardingCompleted(completed: Boolean) {
        context.appSettingsDataStore.edit { prefs ->
            prefs[onboardingCompletedKey] = completed
            prefs[permissionGuideSeenKey] = completed
        }
    }

    val settings: Flow<AppSettings> = context.appSettingsDataStore.data.map { prefs ->
        AppSettings(
            activeUsername = prefs[activeUsernameKey] ?: defaults.activeUsername,
            rememberPassword = prefs[rememberPasswordKey] ?: defaults.rememberPassword,
            termStartDateIso = prefs[termStartDateIsoKey] ?: defaults.termStartDateIso,
            remindLeadMinutes = prefs[remindLeadMinutesKey] ?: defaults.remindLeadMinutes,
            liveCourseEnabled = prefs[liveCourseEnabledKey] ?: defaults.liveCourseEnabled,
            routeMode = prefs[routeModeKey]?.takeIf { it in routeModes } ?: defaults.routeMode,
            subscribedCollegeIds = prefs[subscribedCollegeIdsKey]?.split(',')
                ?.filter(String::isNotBlank)?.toSet() ?: defaults.subscribedCollegeIds,
            dormRoomJson = prefs[dormRoomJsonKey] ?: defaults.dormRoomJson,
            airconRoomJson = prefs[airconRoomJsonKey] ?: defaults.airconRoomJson,
            dormBalance = decodeBalance(prefs[dormBalanceKey]),
            airconBalance = decodeBalance(prefs[airconBalanceKey]),
            autoCheckUpdates = prefs[autoCheckUpdatesKey] ?: defaults.autoCheckUpdates,
            includeBetaUpdates = prefs[includeBetaUpdatesKey] ?: defaults.includeBetaUpdates,
            homePinnedToolIds = prefs[homePinnedToolIdsKey]
                ?.split(',')
                ?.map(String::trim)
                ?.filter(String::isNotBlank)
                ?.distinct()
                ?: defaults.homePinnedToolIds,
            homeWidgetsRaw = prefs[homeWidgetsKey] ?: defaults.homeWidgetsRaw,
            subscribedNoticeKeywords = prefs[subscribedNoticeKeywordsKey]
                ?.split('\u001F')
                ?.map(String::trim)
                ?.filter(String::isNotBlank)
                ?.toSet()
                ?: defaults.subscribedNoticeKeywords,
        )
    }

    suspend fun setActiveUsername(username: String) {
        context.appSettingsDataStore.edit { it.updateActiveUsername(username) }
    }

    suspend fun setRememberPassword(enabled: Boolean) {
        context.appSettingsDataStore.edit { it[rememberPasswordKey] = enabled }
    }

    suspend fun setTermStartDateIso(dateIso: String) {
        context.appSettingsDataStore.edit { it[termStartDateIsoKey] = dateIso }
    }

    suspend fun setRemindLeadMinutes(minutes: Int) {
        context.appSettingsDataStore.edit { it[remindLeadMinutesKey] = minutes }
    }

    suspend fun setLiveCourseEnabled(enabled: Boolean) {
        context.appSettingsDataStore.edit { it[liveCourseEnabledKey] = enabled }
    }

    suspend fun setRouteMode(mode: String) {
        require(mode in routeModes) { "Unsupported route mode" }
        context.appSettingsDataStore.edit { it[routeModeKey] = mode }
    }

    suspend fun setAutoCheckUpdates(enabled: Boolean) {
        context.appSettingsDataStore.edit { it[autoCheckUpdatesKey] = enabled }
    }

    suspend fun setIncludeBetaUpdates(enabled: Boolean) {
        context.appSettingsDataStore.edit { it[includeBetaUpdatesKey] = enabled }
    }

    suspend fun setHomePinnedToolIds(ids: List<String>) {
        val clean = ids.map(String::trim).filter(String::isNotBlank).distinct()
        context.appSettingsDataStore.edit { prefs ->
            if (clean.isEmpty()) prefs.remove(homePinnedToolIdsKey)
            else prefs[homePinnedToolIdsKey] = clean.joinToString(",")
        }
    }

    suspend fun setHomeWidgetsRaw(raw: String) {
        val clean = raw.trim()
        context.appSettingsDataStore.edit { prefs ->
            if (clean.isEmpty()) prefs.remove(homeWidgetsKey)
            else prefs[homeWidgetsKey] = clean
        }
    }

    suspend fun setSubscribedNoticeKeywords(keywords: Set<String>) {
        val clean = keywords.map { it.trim().replace("\u001F", "") }.filter(String::isNotBlank).distinct().take(12)
        context.appSettingsDataStore.edit { prefs ->
            if (clean.isEmpty()) prefs.remove(subscribedNoticeKeywordsKey)
            else prefs[subscribedNoticeKeywordsKey] = clean.joinToString("\u001F")
        }
    }

    internal suspend fun clearElectricityBalanceCache() {
        context.appSettingsDataStore.edit {
            it.remove(dormBalanceKey)
            it.remove(airconBalanceKey)
        }
    }

    suspend fun setSubscribedCollegeIds(ids: Set<String>) {
        context.appSettingsDataStore.edit { it[subscribedCollegeIdsKey] = ids.joinToString(",") }
    }

    suspend fun setDormRoomJson(json: String) {
        context.appSettingsDataStore.edit {
            if (it[dormRoomJsonKey] != json) it.remove(dormBalanceKey)
            it[dormRoomJsonKey] = json
        }
    }

    suspend fun setAirconRoomJson(json: String) {
        context.appSettingsDataStore.edit {
            if (it[airconRoomJsonKey] != json) it.remove(airconBalanceKey)
            it[airconRoomJsonKey] = json
        }
    }

    internal suspend fun cacheElectricityBalance(
        username: String,
        roomJson: String,
        isAircon: Boolean,
        balance: ElectricityBalanceCache?,
    ) {
        val roomKey = if (isAircon) airconRoomJsonKey else dormRoomJsonKey
        val balanceKey = if (isAircon) airconBalanceKey else dormBalanceKey
        context.appSettingsDataStore.edit { prefs ->
            if (username.isBlank() || prefs[activeUsernameKey] != username || prefs[roomKey] != roomJson) return@edit
            if (balance == null) prefs.remove(balanceKey)
            else prefs[balanceKey] = Json.encodeToString(balance)
        }
    }

    internal suspend fun setSchoolLogin(username: String, rememberPassword: Boolean) {
        context.appSettingsDataStore.edit {
            it.updateActiveUsername(username)
            it[rememberPasswordKey] = rememberPassword
        }
    }

    private fun androidx.datastore.preferences.core.MutablePreferences.updateActiveUsername(username: String) {
        if (this[activeUsernameKey] != username) {
            remove(dormBalanceKey)
            remove(airconBalanceKey)
        }
        this[activeUsernameKey] = username
    }

    private fun decodeBalance(raw: String?): ElectricityBalanceCache? =
        raw?.let { runCatching { Json.decodeFromString<ElectricityBalanceCache>(it) }.getOrNull() }

    internal suspend fun getOrCreateCasDeviceId(): String =
        checkNotNull(context.appSettingsDataStore.edit { prefs ->
            if (prefs[casDeviceIdKey] == null) {
                prefs[casDeviceIdKey] = UUID.randomUUID().toString().replace("-", "")
            }
        }[casDeviceIdKey])
}
