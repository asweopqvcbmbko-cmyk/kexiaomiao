package cn.edu.haust.campusassistant;

import android.app.AlarmManager;
import android.app.KeyguardManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

/**
 * 作业/章节测验结束前 3 小时手机端原生强制弹窗（支持锁屏亮屏弹出与桌面上层悬浮弹出）。
 * exported="false"，仅由 NativePushReceiver / 本应用定时闹钟触发。
 */
public class DdlAlertActivity extends AppCompatActivity {
    private static final long SNOOZE_MS = 30 * 60_000L;

    private String alertTitle = "距离截止不足 3 小时！";
    private String alertBody = "检测到学习通作业或章节测验临近截止，请立即前往提交。";
    private int alertId = NativePushReceiver.DDL_NOTIFICATION_ID;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyLockScreenFlags();
        setFinishOnTouchOutside(false);
        readExtras(getIntent());
        setContentView(buildAlertView());
        triggerUrgentVibration();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readExtras(intent);
        setContentView(buildAlertView());
        triggerUrgentVibration();
    }

    @Override
    public void onBackPressed() {
        // 阻止误按返回键静默跳过，改为明确延后 30 分钟
        snoozeAndFinish();
    }

    private void applyLockScreenFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        );
    }

    private void readExtras(Intent intent) {
        if (intent == null) return;
        alertId = intent.getIntExtra(NativePushReceiver.EXTRA_ID, NativePushReceiver.DDL_NOTIFICATION_ID);
        String t = intent.getStringExtra(NativePushReceiver.EXTRA_TITLE);
        String b = intent.getStringExtra(NativePushReceiver.EXTRA_BODY);
        if (t != null && !t.trim().isEmpty()) alertTitle = t.trim();
        if (b != null && !b.trim().isEmpty()) alertBody = b.trim();
    }

    private void triggerUrgentVibration() {
        try {
            long[] pattern = new long[]{0L, 200L, 90L, 240L, 90L, 280L};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                if (vm != null) {
                    Vibrator v = vm.getDefaultVibrator();
                    if (v != null && v.hasVibrator()) {
                        v.vibrate(VibrationEffect.createWaveform(pattern, -1));
                    }
                }
            } else {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null && v.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        v.vibrate(VibrationEffect.createWaveform(pattern, -1));
                    } else {
                        v.vibrate(pattern, -1);
                    }
                }
            }
        } catch (Exception ignored) {
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        ));
    }

    private View buildAlertView() {
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;

        int cardBg = dark ? Color.parseColor("#24141A") : Color.parseColor("#FFF9F8");
        int cardStroke = dark ? Color.parseColor("#66FF453A") : Color.parseColor("#44FF3B30");
        int innerBg = dark ? Color.parseColor("#18FFFFFF") : Color.parseColor("#FFFFFFFF");
        int inkPrimary = dark ? Color.parseColor("#F5F7FC") : Color.parseColor("#14192B");
        int inkSecondary = dark ? Color.parseColor("#CBD5E1") : Color.parseColor("#475569");
        int badgeBg = dark ? Color.parseColor("#38FF453A") : Color.parseColor("#20FF3B30");
        int badgeFg = dark ? Color.parseColor("#FF8A80") : Color.parseColor("#D9261C");
        int secBtnBg = dark ? Color.parseColor("#22FFFFFF") : Color.parseColor("#120F172A");

        FrameLayout root = new FrameLayout(this);
        root.setPadding(dp(18), dp(24), dp(18), dp(24));

        ScrollView scroll = new ScrollView(this);
        FrameLayout.LayoutParams scrollLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
        );
        scroll.setFillViewport(false);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(20), dp(22), dp(20), dp(18));
        GradientDrawable cardDrawable = new GradientDrawable();
        cardDrawable.setColor(cardBg);
        cardDrawable.setCornerRadius(dp(28));
        cardDrawable.setStroke(dp(1), cardStroke);
        card.setBackground(cardDrawable);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            card.setElevation(dp(18));
        }

        // 顶部红色紧急徽章
        TextView badge = new TextView(this);
        badge.setText("🚨 学习通作业结束前 3 小时强制提醒");
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
        badge.setTypeface(null, Typeface.BOLD);
        badge.setTextColor(badgeFg);
        badge.setPadding(dp(12), dp(5), dp(12), dp(5));
        GradientDrawable badgeBgDrawable = new GradientDrawable();
        badgeBgDrawable.setColor(badgeBg);
        badgeBgDrawable.setCornerRadius(dp(999));
        badge.setBackground(badgeBgDrawable);
        card.addView(badge);

        // 主标题
        TextView titleView = new TextView(this);
        titleView.setText(alertTitle);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        titleView.setTypeface(null, Typeface.BOLD);
        titleView.setTextColor(inkPrimary);
        titleView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        titleLp.topMargin = dp(12);
        titleView.setLayoutParams(titleLp);
        card.addView(titleView);

        // 任务详情卡
        LinearLayout detailBox = new LinearLayout(this);
        detailBox.setOrientation(LinearLayout.VERTICAL);
        detailBox.setPadding(dp(14), dp(12), dp(14), dp(12));
        GradientDrawable detailDrawable = new GradientDrawable();
        detailDrawable.setColor(innerBg);
        detailDrawable.setCornerRadius(dp(18));
        detailDrawable.setStroke(dp(1), cardStroke);
        detailBox.setBackground(detailDrawable);
        LinearLayout.LayoutParams detailLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        detailLp.topMargin = dp(14);
        detailBox.setLayoutParams(detailLp);

        TextView bodyView = new TextView(this);
        bodyView.setText(alertBody);
        bodyView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        bodyView.setLineSpacing(dp(4), 1f);
        bodyView.setTextColor(inkPrimary);
        detailBox.addView(bodyView);

        TextView hintView = new TextView(this);
        hintView.setText("点击下方按钮直达河科汇 → 学习通提交页，避免临近截止忘交作业。");
        hintView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f);
        hintView.setTextColor(inkSecondary);
        LinearLayout.LayoutParams hintLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        hintLp.topMargin = dp(8);
        hintView.setLayoutParams(hintLp);
        detailBox.addView(hintView);
        card.addView(detailBox);

        // 主操作按钮：立即去交作业
        TextView goBtn = new TextView(this);
        goBtn.setText("立即打开河科汇去交作业  ›");
        goBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15.5f);
        goBtn.setTypeface(null, Typeface.BOLD);
        goBtn.setTextColor(Color.WHITE);
        goBtn.setGravity(Gravity.CENTER);
        goBtn.setMinHeight(dp(48));
        goBtn.setPadding(dp(16), dp(12), dp(16), dp(12));
        GradientDrawable goBg = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{Color.parseColor("#FF564D"), Color.parseColor("#E61C12")}
        );
        goBg.setCornerRadius(dp(16));
        goBtn.setBackground(goBg);
        LinearLayout.LayoutParams goLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        goLp.topMargin = dp(16);
        goBtn.setLayoutParams(goLp);
        goBtn.setOnClickListener(v -> openAppRescue());
        card.addView(goBtn);

        // 次操作行：30 分钟后再弹 + 我知道了
        LinearLayout subRow = new LinearLayout(this);
        subRow.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        subLp.topMargin = dp(10);
        subRow.setLayoutParams(subLp);

        TextView snoozeBtn = new TextView(this);
        snoozeBtn.setText("30 分钟后再弹");
        snoozeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        snoozeBtn.setTypeface(null, Typeface.BOLD);
        snoozeBtn.setTextColor(inkPrimary);
        snoozeBtn.setGravity(Gravity.CENTER);
        snoozeBtn.setMinHeight(dp(42));
        GradientDrawable secDrawable1 = new GradientDrawable();
        secDrawable1.setColor(secBtnBg);
        secDrawable1.setCornerRadius(dp(14));
        snoozeBtn.setBackground(secDrawable1);
        LinearLayout.LayoutParams sLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        sLp.rightMargin = dp(8);
        snoozeBtn.setLayoutParams(sLp);
        snoozeBtn.setOnClickListener(v -> snoozeAndFinish());
        subRow.addView(snoozeBtn);

        TextView ackBtn = new TextView(this);
        ackBtn.setText("知道了");
        ackBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13.5f);
        ackBtn.setTypeface(null, Typeface.BOLD);
        ackBtn.setTextColor(inkSecondary);
        ackBtn.setGravity(Gravity.CENTER);
        ackBtn.setMinHeight(dp(42));
        GradientDrawable secDrawable2 = new GradientDrawable();
        secDrawable2.setColor(secBtnBg);
        secDrawable2.setCornerRadius(dp(14));
        ackBtn.setBackground(secDrawable2);
        LinearLayout.LayoutParams aLp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        ackBtn.setLayoutParams(aLp);
        ackBtn.setOnClickListener(v -> finish());
        subRow.addView(ackBtn);

        card.addView(subRow);

        scroll.addView(card);
        root.addView(scroll, scrollLp);
        return root;
    }

    private void openAppRescue() {
        NativePushReceiver.cancelNotificationById(this, alertId);
        Intent launch = new Intent(this, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        launch.putExtra(NativePushReceiver.EXTRA_ROUTE, "ddl-alert");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            KeyguardManager km = getSystemService(KeyguardManager.class);
            if (km != null && km.isKeyguardLocked()) {
                km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                    @Override
                    public void onDismissSucceeded() {
                        startActivity(launch);
                        finish();
                    }

                    @Override
                    public void onDismissCancelled() {
                        startActivity(launch);
                        finish();
                    }
                });
                return;
            }
        }
        startActivity(launch);
        finish();
    }

    private void snoozeAndFinish() {
        NativePushReceiver.cancelNotificationById(this, alertId);
        AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            long triggerAt = System.currentTimeMillis() + SNOOZE_MS;
            PendingIntent pi = NativePushReceiver.buildAlarmPendingIntent(
                    this,
                    NativePushReceiver.DDL_NOTIFICATION_ID,
                    NativePushReceiver.CHANNEL_DDL,
                    alertTitle,
                    alertBody,
                    "ddl-alert",
                    true,
                    PendingIntent.FLAG_UPDATE_CURRENT
            );
            NativePushReceiver.scheduleSingleAlarm(
                    this, am, triggerAt, pi, NativePushReceiver.canUseExactAlarms(this), true
            );
        }
        Toast.makeText(this, "已延后 30 分钟后再次弹窗提醒", Toast.LENGTH_SHORT).show();
        finish();
    }
}
