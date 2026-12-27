package cn.edu.haust.campusassistant;

import android.app.ActivityManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.content.ContextCompat;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.getcapacitor.BridgeActivity;

import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends BridgeActivity {
    static final String THEME_PREFS_NAME = "haust_theme_prefs";
    static final String KEY_THEME_MODE = "theme_mode";
    static final String KEY_HIDE_FROM_RECENTS = "hide_from_recents";
    private static final AtomicBoolean SCREEN_RECEIVER_REGISTERED = new AtomicBoolean(false);
    private static volatile long lastScreenHealUptimeMs = 0L;
    private boolean firstPaintReady;

    static int nightModeFor(String mode) {
        if ("light".equals(mode)) return AppCompatDelegate.MODE_NIGHT_NO;
        if ("dark".equals(mode)) return AppCompatDelegate.MODE_NIGHT_YES;
        return AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM;
    }

    @Override
    protected void attachBaseContext(Context base) {
        String mode = base.getSharedPreferences(THEME_PREFS_NAME, MODE_PRIVATE).getString(KEY_THEME_MODE, "system");
        // Let AppCompat apply the override before SplashScreen resolves the launch theme.
        AppCompatDelegate.setDefaultNightMode(nightModeFor(mode));
        super.attachBaseContext(base);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        long splashDeadline = SystemClock.uptimeMillis() + 750L;
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !firstPaintReady && SystemClock.uptimeMillis() < splashDeadline);
        splash.setOnExitAnimationListener(provider -> provider.getView().animate()
                .alpha(0f)
                .setDuration(180L)
                .withEndAction(provider::remove)
                .start());

        // 数据层要用的「隐藏浏览器」插件，必须在 super.onCreate 之前注册
        registerPlugin(SchoolBrowserPlugin.class);
        registerPlugin(CampusAIPlugin.class);
        registerPlugin(SchoolCredentialsPlugin.class);
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(DeviceAuthPlugin.class);
        registerPlugin(NativePushPlugin.class);
        registerPlugin(CampusLiveIslandPlugin.class);
        registerPlugin(CampusWidgetPlugin.class);
        registerPlugin(CalendarSyncPlugin.class);
        registerPlugin(ParcelImportPlugin.class);
        super.onCreate(savedInstanceState);
        applyLaunchColors();
        NativePushPlugin.captureIntent(getIntent());
        registerScreenSelfHealReceiver(getApplicationContext());

        // 禁用系统级 Force Dark（鸿蒙卓易通/部分 ROM 会将深色卡片阴影反色为刺眼白光晕）
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                getWindow().getDecorView().setForceDarkAllowed(false);
            } catch (Exception ignored) {
            }
        }

        // 禁用 Android 12+ 系统级 WebView 边缘果冻拉伸与全局双指缩放，保持原生 App 1:1 手感
        if (bridge != null && bridge.getWebView() != null) {
            WebView webView = bridge.getWebView();
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    webView.setForceDarkAllowed(false);
                } catch (Exception ignored) {
                }
            }
            WebSettings settings = webView.getSettings();
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
            if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false);
            }
            if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK)) {
                WebSettingsCompat.setForceDark(settings, WebSettingsCompat.FORCE_DARK_OFF);
            }
        }

        // 迁移至 OnBackPressedDispatcher，兼容 Android 16 (targetSdk 36) 预测性返回手势
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleBackNavigation();
            }
        });
    }

    void markFirstPaintReady() {
        firstPaintReady = true;
    }

    @SuppressWarnings("deprecation")
    private void applyLaunchColors() {
        boolean isDark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        int color = isDark ? Color.BLACK : 0xFFF4F6FA;
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView != null) webView.setBackgroundColor(color);
        getWindow().setBackgroundDrawable(new ColorDrawable(color));
        getWindow().setStatusBarColor(color);
        getWindow().setNavigationBarColor(color);
        WindowInsetsControllerCompat insets = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        insets.setAppearanceLightStatusBars(!isDark);
        insets.setAppearanceLightNavigationBars(!isDark);
    }

    /**
     * WebView 的 Cookie 只在内存里攒着，隔一阵才异步落盘；进程被划掉 / 强停 /
     * 系统回收时会丢。登录态（CAS 的 TGC、webvpn 的 sid）全在这套 Cookie 里，
     * 丢了就得重新登录，所以离开前台时强制落一次盘。
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        NativePushPlugin.captureIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        applyExcludeFromRecents(this, false);
    }

    @Override
    public void onPause() {
        flushCookies();
        super.onPause();
    }

    @Override
    public void onStop() {
        flushCookies();
        boolean hide = getSharedPreferences(NativePushReceiver.PREFS_NAME, MODE_PRIVATE)
                .getBoolean(KEY_HIDE_FROM_RECENTS, false);
        if (hide) applyExcludeFromRecents(this, true);
        super.onStop();
    }

    /** 控制最近任务卡片是否隐藏（防一键清理误杀闹钟与实况，参照 SleepDown-Schedule） */
    static void applyExcludeFromRecents(Context ctx, boolean excluded) {
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) return;
            List<ActivityManager.AppTask> tasks = am.getAppTasks();
            if (tasks == null) return;
            for (ActivityManager.AppTask task : tasks) {
                try {
                    task.setExcludeFromRecents(excluded);
                } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    /** 亮屏 / 解锁即时自愈：若休眠期间实况倒计时或课程边界滞后，亮屏瞬间立即补刷 */
    private static void registerScreenSelfHealReceiver(Context appCtx) {
        if (appCtx == null || !SCREEN_RECEIVER_REGISTERED.compareAndSet(false, true)) return;
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_SCREEN_ON);
            filter.addAction(Intent.ACTION_USER_PRESENT);
            BroadcastReceiver receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context ctx, Intent intent) {
                    if (ctx == null || intent == null) return;
                    long nowUp = SystemClock.uptimeMillis();
                    if (nowUp - lastScreenHealUptimeMs < 3_000L) return;
                    lastScreenHealUptimeMs = nowUp;
                    if (!LiveCourseController.isLiveOrQuietActive(ctx)) return;
                    NativePushReceiver.withShortWakeLock(ctx, "screen_heal", 4_000L, () ->
                            LiveCourseController.refreshNow(ctx.getApplicationContext())
                    );
                }
            };
            ContextCompat.registerReceiver(appCtx, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
        } catch (Exception ignored) {
            SCREEN_RECEIVER_REGISTERED.set(false);
        }
    }

    /**
     * 返回键（含手势侧滑）：优先处理原生 Overlay（网页后退或关闭），
     * 再交给界面自己的「弹窗 → 子页 → 首页」逐级返回，都处理完了才退到桌面。
     */
    private void handleBackNavigation() {
        if (SchoolBrowserPlugin.handleBackPress()) return;

        WebView web = bridge != null ? bridge.getWebView() : null;
        if (web == null) {
            moveTaskToBack(true);
            return;
        }
        try {
            // 界面注册的 window.__haustBack()：处理了返回 true，没处理返回 false
            web.evaluateJavascript("(window.__haustBack&&window.__haustBack())?'1':'0'", value -> {
                boolean handled = value != null && (value.equals("\"1\"") || value.equals("1"));
                if (!handled) moveTaskToBack(true);
            });
        } catch (Exception e) {
            moveTaskToBack(true);
        }
    }

    private void flushCookies() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
    }
}
