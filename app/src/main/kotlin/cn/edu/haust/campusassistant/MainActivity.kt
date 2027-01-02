package cn.edu.haust.campusassistant

import cn.edu.haust.campusassistant.core.designsystem.AccentPaletteMode
import cn.edu.haust.campusassistant.core.database.LaunchGuide
import android.app.ActivityManager
import android.app.UiModeManager
import android.content.Intent
import android.content.res.Configuration
import android.content.res.Resources
import android.database.ContentObserver
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.animation.DecelerateInterpolator
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cn.edu.haust.campusassistant.core.analytics.AnonymousDauTracker
import cn.edu.haust.campusassistant.core.database.AppPreferencesDataStore
import cn.edu.haust.campusassistant.core.designsystem.DevicePerformanceTier
import cn.edu.haust.campusassistant.core.designsystem.KeXiaoMiaoTheme
import cn.edu.haust.campusassistant.core.designsystem.SideRailPosition
import cn.edu.haust.campusassistant.core.designsystem.UiStyle
import cn.edu.haust.campusassistant.core.designsystem.detectDevicePerformanceTier
import cn.edu.haust.campusassistant.core.designsystem.resolveUiPalette
import androidx.compose.ui.graphics.toArgb
import cn.edu.haust.campusassistant.core.designsystem.ThemeRevealController
import cn.edu.haust.campusassistant.core.designsystem.ThemeRevealHost
import cn.edu.haust.campusassistant.core.designsystem.VisualEffectMode
import cn.edu.haust.campusassistant.core.designsystem.resolveDarkTheme
import cn.edu.haust.campusassistant.core.push.NativePushManager
import cn.edu.haust.campusassistant.feature.main.MainShellScreen
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : ComponentActivity() {
    @Inject lateinit var push: NativePushManager
    @Inject lateinit var preferences: AppPreferencesDataStore

    private var systemDark by mutableStateOf(false)
    private var nightModeObserver: ContentObserver? = null

    private fun readSystemNightMode(config: Configuration = resources.configuration): Boolean {
        // 1. Check System global Resources first: Xiaomi HyperOS may override an app's own
        //    Activity configuration uiMode to UI_MODE_NIGHT_NO even when system dark mode is active.
        val sysNight = Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        if (sysNight == Configuration.UI_MODE_NIGHT_YES) return true

        // 2. Check Activity & Application configurations next.
        val appConfigs = listOf(config, applicationContext.resources.configuration)
        for (cfg in appConfigs) {
            if ((cfg.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES) {
                return true
            }
        }

        // 3. Check Android/MIUI real computed system night settings (handles scheduled/auto dark mode
        //    where UiModeManager.nightMode is MODE_NIGHT_AUTO=0 and per-app uiMode was forced light).
        val computed = runCatching {
            Settings.Secure.getInt(contentResolver, "ui_night_mode_last_computed", -1)
        }.getOrDefault(-1)
        if (computed == 1) return true
        val miuiDark = runCatching {
            Settings.System.getInt(contentResolver, "dark_mode_enable", -1)
        }.getOrDefault(-1)
        if (miuiDark == 1) return true
        if (computed == 0 && miuiDark <= 0) return false

        // 4. Standard UiModeManager / fallback check.
        if (sysNight == Configuration.UI_MODE_NIGHT_NO) return false
        val uiModeManager = getSystemService(UiModeManager::class.java)
        return uiModeManager?.nightMode == UiModeManager.MODE_NIGHT_YES
    }

    private fun registerNightModeObserver() {
        if (nightModeObserver != null) return
        val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) {
                systemDark = readSystemNightMode()
            }
        }
        nightModeObserver = observer
        val uris = listOf(
            Settings.Secure.getUriFor("ui_night_mode"),
            Settings.Secure.getUriFor("ui_night_mode_last_computed"),
            Settings.System.getUriFor("dark_mode_enable"),
        )
        uris.forEach { uri ->
            runCatching { contentResolver.registerContentObserver(uri, false, observer) }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        installNativeSplashExitAnimation()
        systemDark = readSystemNightMode()
        registerNightModeObserver()
        AnonymousDauTracker.reportDailyActive(applicationContext, delayMs = 2_500L)
        push.captureNotificationRoute(intent)
        push.registerScreenSelfHeal()
        enableEdgeToEdge()
        val systemBars = WindowCompat.getInsetsController(window, window.decorView)
        val defaultVisualKey = if (detectDevicePerformanceTier(applicationContext) == DevicePerformanceTier.LOW_END) {
            "low_power"
        } else {
            "liquid"
        }
        val initialUiStyle = preferences.readCachedUiStyle()
        setContent {
            val themeMode by preferences.themeMode.collectAsStateWithLifecycle(initialValue = "system")
            val visualModeKey by preferences.visualEffectMode.collectAsStateWithLifecycle(initialValue = defaultVisualKey)
            val guide by preferences.launchGuide.collectAsStateWithLifecycle(initialValue = null)
            val uiStyleKey by preferences.uiStyle.collectAsStateWithLifecycle(initialValue = null)
            val visualEffectMode = VisualEffectMode.fromKey(visualModeKey)
            val uiStyle = uiStyleKey?.let { UiStyle.fromKey(it) } ?: initialUiStyle
            val accent by preferences.accentPalette.collectAsStateWithLifecycle(initialValue = AccentPaletteMode.WINTER_NIGHT)
            val sideRailPosKey by preferences.sideRailPosition.collectAsStateWithLifecycle(initialValue = SideRailPosition.LEFT.key)
            val sideRailPosition = SideRailPosition.fromKey(sideRailPosKey)
            val darkTheme = resolveDarkTheme(themeMode, systemDark)
            val themeRevealController = androidx.compose.runtime.remember { ThemeRevealController() }
            var winterHeroVisible by androidx.compose.runtime.remember(uiStyle) { mutableStateOf(uiStyle == UiStyle.WINTER) }
            SideEffect {
                val barStyle = if (darkTheme) {
                    SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(android.graphics.Color.TRANSPARENT, android.graphics.Color.TRANSPARENT)
                }
                enableEdgeToEdge(statusBarStyle = barStyle, navigationBarStyle = barStyle)
                systemBars.isAppearanceLightStatusBars = !darkTheme && !(uiStyle == UiStyle.WINTER && winterHeroVisible)
                systemBars.isAppearanceLightNavigationBars = !darkTheme
                window.decorView.setBackgroundColor(
                    if (uiStyle == UiStyle.WINTER) resolveUiPalette(darkTheme, uiStyle, accent).ground.toArgb() else if (darkTheme) android.graphics.Color.BLACK else android.graphics.Color.parseColor("#F5F6FA")
                )
            }
            // The mirror can be absent after an upgrade. Use it for the window only and
            // wait for DataStore before mounting either home (especially the map WebView).
            val launchGuide = guide ?: return@setContent
            if (uiStyleKey == null) return@setContent
            KeXiaoMiaoTheme(darkTheme = darkTheme, visualEffectMode = visualEffectMode, uiStyle = uiStyle, accent = accent) {
                ThemeRevealHost(
                    darkTheme = darkTheme,
                    systemDark = systemDark,
                    controller = themeRevealController,
                ) {
                    MainShellScreen(
                        themeMode = themeMode,
                        visualEffectMode = visualEffectMode,
                        sideRailPosition = sideRailPosition,
                        launchGuide = launchGuide,
                        onWinterHeroVisibilityChange = { winterHeroVisible = it },
                    )
                }
            }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        systemDark = readSystemNightMode(newConfig)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        push.captureNotificationRoute(intent)
    }

    override fun onResume() {
        super.onResume()
        systemDark = readSystemNightMode()
        AnonymousDauTracker.reportDailyActive(applicationContext)
        applyExcludeFromRecents(false)
        push.onActivityResumed()
    }

    override fun onStop() {
        applyExcludeFromRecents(push.hideFromRecents)
        super.onStop()
    }

    override fun onDestroy() {
        nightModeObserver?.let { runCatching { contentResolver.unregisterContentObserver(it) } }
        nightModeObserver = null
        super.onDestroy()
    }

    private fun installNativeSplashExitAnimation() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        runCatching {
            splashScreen.setOnExitAnimationListener { splashView ->
                val animatorScale = runCatching {
                    Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
                }.getOrDefault(1f)
                if (animatorScale == 0f) {
                    runCatching { splashView.remove() }
                    return@setOnExitAnimationListener
                }
                val interp = DecelerateInterpolator()
                runCatching {
                    splashView.iconView?.animate()
                        ?.scaleX(1.15f)
                        ?.scaleY(1.15f)
                        ?.alpha(0f)
                        ?.setDuration(220L)
                        ?.setInterpolator(interp)
                        ?.start()
                    splashView.animate()
                        .alpha(0f)
                        .setDuration(260L)
                        .setInterpolator(interp)
                        .withEndAction { runCatching { splashView.remove() } }
                        .start()
                }.onFailure {
                    runCatching { splashView.remove() }
                }
            }
        }
    }

    private fun applyExcludeFromRecents(excluded: Boolean) {
        val tasks = runCatching { getSystemService(ActivityManager::class.java)?.appTasks }.getOrNull()
        tasks.orEmpty().forEach { runCatching { it.setExcludeFromRecents(excluded) } }
    }
}
