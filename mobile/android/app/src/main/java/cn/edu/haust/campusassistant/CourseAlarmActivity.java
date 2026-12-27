package cn.edu.haust.campusassistant;

import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * 科小喵 · 每日课表自动闹钟全屏锁屏响铃界面。
 * exported="false"，仅由 CourseAlarmService 在到点响铃时拉起。
 */
public class CourseAlarmActivity extends AppCompatActivity {
    private final Handler clockHandler = new Handler(Looper.getMainLooper());
    private TextView clockView;
    private TextView dateView;

    private String alarmTitle = "课表闹钟 · 该起床啦";
    private String alarmBody = "即将开课，请及时起床准备";
    private int snoozeMinutes = 5;

    private final Runnable clockTicker = new Runnable() {
        @Override
        public void run() {
            updateClockTexts();
            clockHandler.postDelayed(this, 1000L);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyLockScreenFlags();
        readExtras();
        CourseAlarmService.registerActiveActivity(this);
        setContentView(buildAlarmView());
        updateClockTexts();
        clockHandler.postDelayed(clockTicker, 1000L);
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readExtras();
        setContentView(buildAlarmView());
        updateClockTexts();
    }

    @Override
    protected void onDestroy() {
        clockHandler.removeCallbacksAndMessages(null);
        CourseAlarmService.unregisterActiveActivity(this);
        super.onDestroy();
    }

    public void finishSafely() {
        if (!isFinishing()) {
            finish();
        }
    }

    @Override
    public void onBackPressed() {
        // 防误按返回键漏起，转为贪睡延后
        CourseAlarmService.snooze(this);
        finishSafely();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // 按音量键快速贪睡，符合安卓手机原生闹钟直觉
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
            CourseAlarmService.snooze(this);
            finishSafely();
            return true;
        }
        return super.onKeyDown(keyCode, event);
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
                        | WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
        );
    }

    private void readExtras() {
        android.content.Intent intent = getIntent();
        if (intent == null) return;
        String t = intent.getStringExtra(NativePushReceiver.EXTRA_TITLE);
        String b = intent.getStringExtra(NativePushReceiver.EXTRA_BODY);
        if (t != null && !t.trim().isEmpty()) alarmTitle = t.trim();
        if (b != null && !b.trim().isEmpty()) alarmBody = b.trim();
        snoozeMinutes = Math.max(3, Math.min(30, intent.getIntExtra(NativePushReceiver.EXTRA_SNOOZE_MINUTES, 5)));
    }

    private void updateClockTexts() {
        Date now = new Date();
        if (clockView != null) {
            clockView.setText(new SimpleDateFormat("HH:mm", Locale.getDefault()).format(now));
        }
        if (dateView != null) {
            dateView.setText(new SimpleDateFormat("M月d日 EEEE", Locale.CHINA).format(now));
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        ));
    }

    private View buildAlarmView() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setPadding(dp(24), dp(68), dp(24), dp(46));

        GradientDrawable bg = new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{
                        Color.parseColor("#0B162C"),
                        Color.parseColor("#112140"),
                        Color.parseColor("#0A101E")
                }
        );
        root.setBackground(bg);

        // 顶部状态胶囊
        TextView pill = new TextView(this);
        pill.setText("⏰ 科小喵 · 课表自动闹钟");
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        pill.setTypeface(null, Typeface.BOLD);
        pill.setTextColor(Color.parseColor("#A5CEFF"));
        pill.setPadding(dp(14), dp(6), dp(14), dp(6));
        GradientDrawable pillBg = new GradientDrawable();
        pillBg.setColor(Color.parseColor("#2454A8FF"));
        pillBg.setCornerRadius(dp(999));
        pillBg.setStroke(dp(1), Color.parseColor("#4454A8FF"));
        pill.setBackground(pillBg);
        root.addView(pill);

        // 超大时钟
        clockView = new TextView(this);
        clockView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 66f);
        clockView.setTypeface(Typeface.create("sans-serif-light", Typeface.BOLD));
        clockView.setTextColor(Color.WHITE);
        clockView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams clockLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        clockLp.topMargin = dp(24);
        clockView.setLayoutParams(clockLp);
        root.addView(clockView);

        // 日期
        dateView = new TextView(this);
        dateView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f);
        dateView.setTextColor(Color.parseColor("#B8C8E6"));
        dateView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams dateLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        dateLp.topMargin = dp(4);
        dateView.setLayoutParams(dateLp);
        root.addView(dateView);

        // 中间课程详情玻璃卡
        LinearLayout infoCard = new LinearLayout(this);
        infoCard.setOrientation(LinearLayout.VERTICAL);
        infoCard.setGravity(Gravity.CENTER_HORIZONTAL);
        infoCard.setPadding(dp(20), dp(20), dp(20), dp(20));
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.parseColor("#24FFFFFF"));
        cardBg.setCornerRadius(dp(24));
        cardBg.setStroke(dp(1), Color.parseColor("#2FFFFFFF"));
        infoCard.setBackground(cardBg);
        LinearLayout.LayoutParams cardLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        cardLp.topMargin = dp(32);
        infoCard.setLayoutParams(cardLp);

        TextView titleView = new TextView(this);
        titleView.setText(alarmTitle);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        titleView.setTypeface(null, Typeface.BOLD);
        titleView.setTextColor(Color.WHITE);
        titleView.setGravity(Gravity.CENTER);
        infoCard.addView(titleView);

        TextView bodyView = new TextView(this);
        bodyView.setText(alarmBody);
        bodyView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        bodyView.setTextColor(Color.parseColor("#D5E3FA"));
        bodyView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        bodyLp.topMargin = dp(8);
        bodyView.setLayoutParams(bodyLp);
        infoCard.addView(bodyView);

        root.addView(infoCard);

        // 弹性占位将操作按钮压到底部单手易按区
        View spacer = new View(this);
        LinearLayout.LayoutParams spacerLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f
        );
        spacer.setLayoutParams(spacerLp);
        root.addView(spacer);

        // 主按钮：关闭闹钟
        TextView dismissBtn = new TextView(this);
        dismissBtn.setText("起床啦 · 关闭闹钟");
        dismissBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f);
        dismissBtn.setTypeface(null, Typeface.BOLD);
        dismissBtn.setTextColor(Color.WHITE);
        dismissBtn.setGravity(Gravity.CENTER);
        dismissBtn.setPadding(dp(20), dp(16), dp(20), dp(16));
        GradientDrawable dismissBg = new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{Color.parseColor("#007AFF"), Color.parseColor("#3295FF")}
        );
        dismissBg.setCornerRadius(dp(999));
        dismissBtn.setBackground(dismissBg);
        LinearLayout.LayoutParams dismissLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        dismissBtn.setLayoutParams(dismissLp);
        dismissBtn.setOnClickListener(v -> {
            CourseAlarmService.dismiss(this);
            finishSafely();
        });
        root.addView(dismissBtn);

        // 次按钮：贪睡再响
        TextView snoozeBtn = new TextView(this);
        snoozeBtn.setText("再睡 " + snoozeMinutes + " 分钟（按音量键也可延后）");
        snoozeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        snoozeBtn.setTypeface(null, Typeface.BOLD);
        snoozeBtn.setTextColor(Color.parseColor("#E2ECFF"));
        snoozeBtn.setGravity(Gravity.CENTER);
        snoozeBtn.setPadding(dp(20), dp(14), dp(20), dp(14));
        GradientDrawable snoozeBg = new GradientDrawable();
        snoozeBg.setColor(Color.parseColor("#24FFFFFF"));
        snoozeBg.setCornerRadius(dp(999));
        snoozeBg.setStroke(dp(1), Color.parseColor("#33FFFFFF"));
        snoozeBtn.setBackground(snoozeBg);
        LinearLayout.LayoutParams snoozeLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        snoozeLp.topMargin = dp(12);
        snoozeBtn.setLayoutParams(snoozeLp);
        snoozeBtn.setOnClickListener(v -> {
            CourseAlarmService.snooze(this);
            finishSafely();
        });
        root.addView(snoozeBtn);

        return root;
    }
}
