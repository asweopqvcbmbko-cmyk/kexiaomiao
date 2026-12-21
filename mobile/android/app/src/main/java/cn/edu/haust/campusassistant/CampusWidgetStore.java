package cn.edu.haust.campusassistant;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * 科小喵安卓桌面小组件统一存储与原生矢量 RemoteViews 渲染器：
 * - 背景采用轻量磨砂渐变 + 微光边缘 Bitmap（<200KB）；
 * - 全部文字、卡片与网格采用 100% 原生 XML TextView + 矢量圆角 Shape，在 2K/4K 屏下保持原生矢量锐度、零模糊零拉伸。
 */
public final class CampusWidgetStore {
    public static final String PREFS_NAME = "haust_campus_widgets_v1";
    private static final String KEY_SNAPSHOT = "snapshot_json";
    private static final String KEY_STYLE = "appearance_style";
    private static final String KEY_OPACITY = "appearance_opacity";
    private static final String KEY_SHOW_WEEKEND = "appearance_show_weekend";

    private static final String[] WEEKDAY_CN = {"", "周一", "周二", "周三", "周四", "周五", "周六", "周日"};

    private static final int[] CARD_DRAWABLES = {
            R.drawable.widget_card_0,
            R.drawable.widget_card_1,
            R.drawable.widget_card_2,
            R.drawable.widget_card_3,
            R.drawable.widget_card_4,
            R.drawable.widget_card_5
    };
    private static final int[] BAR_DRAWABLES = {
            R.drawable.widget_bar_0,
            R.drawable.widget_bar_1,
            R.drawable.widget_bar_2,
            R.drawable.widget_bar_3,
            R.drawable.widget_bar_4,
            R.drawable.widget_bar_5
    };
    private static final int[] LIGHT_ACCENT = {
            0xFF5560F5, 0xFF1F9D75, 0xFFE07A2F, 0xFF8B5CF6, 0xFF2B83D9, 0xFFD94B7A
    };
    private static final int[] DARK_ACCENT = {
            0xFF8E97FF, 0xFF5AD4AA, 0xFFFFAC6B, 0xFFB899FF, 0xFF6BB7FF, 0xFFFF82AB
    };
    private static final int[] WEEK_ROW_IDS = {
            R.id.week_row_1, R.id.week_row_2, R.id.week_row_3, R.id.week_row_4, R.id.week_row_5
    };
    private static final int[] WEEK_SLOT_IDS = {
            R.id.week_slot_1, R.id.week_slot_2, R.id.week_slot_3, R.id.week_slot_4, R.id.week_slot_5
    };

    private CampusWidgetStore() {}

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static void saveSnapshot(Context ctx, String snapshotJson) {
        if (ctx == null || snapshotJson == null) return;
        prefs(ctx).edit().putString(KEY_SNAPSHOT, snapshotJson).apply();
    }

    public static JSONObject readSnapshot(Context ctx) {
        try {
            String raw = prefs(ctx).getString(KEY_SNAPSHOT, "");
            if (raw != null && !raw.trim().isEmpty()) {
                return new JSONObject(raw);
            }
        } catch (Exception ignored) {
        }
        return new JSONObject();
    }

    public static void saveAppearance(Context ctx, String style, int opacity, boolean showWeekend) {
        String safeStyle = "card".equals(style) ? "card" : "glass";
        int safeOpacity = Math.max(35, Math.min(100, opacity));
        prefs(ctx).edit()
                .putString(KEY_STYLE, safeStyle)
                .putInt(KEY_OPACITY, safeOpacity)
                .putBoolean(KEY_SHOW_WEEKEND, showWeekend)
                .apply();
    }

    public static String getStyle(Context ctx) {
        return prefs(ctx).getString(KEY_STYLE, "glass");
    }

    public static int getOpacity(Context ctx) {
        return Math.max(35, Math.min(100, prefs(ctx).getInt(KEY_OPACITY, 86)));
    }

    public static boolean getShowWeekend(Context ctx) {
        return prefs(ctx).getBoolean(KEY_SHOW_WEEKEND, false);
    }

    public static boolean isNightMode(Context ctx) {
        int mode = ctx.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    public static void refreshAllWidgets(Context ctx) {
        if (ctx == null) return;
        Context app = ctx.getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(app);
        if (mgr == null) return;

        updateProvider(app, mgr, TodayScheduleWidgetProvider.class, TodayScheduleWidgetProvider::updateWidget);
        updateProvider(app, mgr, WeekScheduleWidgetProvider.class, WeekScheduleWidgetProvider::updateWidget);
        updateProvider(app, mgr, CampusStatusWidgetProvider.class, CampusStatusWidgetProvider::updateWidget);
    }

    private interface WidgetUpdater {
        void update(Context ctx, AppWidgetManager mgr, int appWidgetId);
    }

    private static void updateProvider(Context ctx, AppWidgetManager mgr, Class<?> cls, WidgetUpdater updater) {
        try {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, cls));
            if (ids == null) return;
            for (int id : ids) {
                updater.update(ctx, mgr, id);
            }
        } catch (Exception ignored) {
        }
    }

    public static PendingIntent createLaunchIntent(Context ctx, String route, int requestCode) {
        Intent intent = new Intent(ctx, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        intent.putExtra(NativePushReceiver.EXTRA_ROUTE, route);
        return PendingIntent.getActivity(
                ctx,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static int todayWeekday1To7() {
        int dow = Calendar.getInstance().get(Calendar.DAY_OF_WEEK);
        return dow == Calendar.SUNDAY ? 7 : (dow - 1);
    }

    private static int colorIndex(String key) {
        if (key == null || key.isEmpty()) return 0;
        return Math.abs(key.hashCode()) % CARD_DRAWABLES.length;
    }

    /** 使用原生 XML 资源（drawable / drawable-night）+ imageAlpha，确保手机切换深浅色时桌面 1 帧自动同步变色 */
    private static void applyAdaptiveBackdrop(Context ctx, RemoteViews views) {
        String style = getStyle(ctx);
        int opacityPct = getOpacity(ctx);
        int alpha = Math.round(255f * (opacityPct / 100f));
        views.setImageViewResource(
                R.id.widget_bg_image,
                "card".equals(style) ? R.drawable.widget_bg_card : R.drawable.widget_bg_glass
        );
        views.setInt(R.id.widget_bg_image, "setImageAlpha", alpha);
    }

    private static final class CourseItem {
        final String name;
        final String room;
        final int weekday;
        final int startPeriod;
        final int endPeriod;
        final String timeText;

        CourseItem(String name, String room, int weekday, int startPeriod, int endPeriod, String timeText) {
            this.name = name;
            this.room = room;
            this.weekday = weekday;
            this.startPeriod = startPeriod;
            this.endPeriod = endPeriod;
            this.timeText = timeText;
        }
    }

    private static List<CourseItem> parseCourses(JSONObject snap) {
        List<CourseItem> out = new ArrayList<>();
        JSONArray arr = snap.optJSONArray("courses");
        if (arr == null) return out;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o == null) continue;
            String name = o.optString("name", "").trim();
            if (name.isEmpty()) continue;
            out.add(new CourseItem(
                    name,
                    o.optString("room", "").trim(),
                    o.optInt("weekday", 1),
                    Math.max(1, o.optInt("startPeriod", 1)),
                    Math.max(1, o.optInt("endPeriod", 2)),
                    o.optString("timeText", "").trim()
            ));
        }
        return out;
    }

    /** 构建 4x2 今日课表原生 RemoteViews（全量 @color / drawable-night 自动跟随系统深浅色） */
    public static RemoteViews buildTodayRemoteViews(Context ctx, int reqCode) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_today_schedule);
        applyAdaptiveBackdrop(ctx, views);
        views.setOnClickPendingIntent(R.id.widget_root, createLaunchIntent(ctx, "schedule", reqCode));

        JSONObject snap = readSnapshot(ctx);
        int currentWeek = snap.optInt("currentWeek", 0);
        int today = todayWeekday1To7();
        List<CourseItem> all = parseCourses(snap);
        List<CourseItem> todayList = new ArrayList<>();
        for (CourseItem item : all) {
            if (item.weekday == today) todayList.add(item);
        }
        Collections.sort(todayList, Comparator.comparingInt(a -> a.startPeriod));

        views.setTextViewText(R.id.today_title, "今日课表 · " + WEEKDAY_CN[today]);
        views.setTextViewText(R.id.today_meta, currentWeek > 0 ? ("第 " + currentWeek + " 周 · " + todayList.size() + " 节") : "科小喵");

        views.removeAllViews(R.id.today_courses_container);
        if (todayList.isEmpty()) {
            views.setViewVisibility(R.id.today_empty_box, View.VISIBLE);
            views.setViewVisibility(R.id.today_courses_container, View.GONE);
            views.setViewVisibility(R.id.today_more_hint, View.GONE);
            views.setTextViewText(R.id.today_empty_title, all.isEmpty() ? "打开科小喵同步课表" : "今日无课 · 好好休息");
            views.setTextViewText(R.id.today_empty_sub, all.isEmpty() ? "登录后桌面小组件会自动刷新本周课程" : "点击卡片查看整周课表与待办");
            return views;
        }

        views.setViewVisibility(R.id.today_empty_box, View.GONE);
        views.setViewVisibility(R.id.today_courses_container, View.VISIBLE);

        int maxRows = Math.min(3, todayList.size());
        for (int i = 0; i < maxRows; i++) {
            CourseItem item = todayList.get(i);
            int idx = colorIndex(item.name);
            RemoteViews row = new RemoteViews(ctx.getPackageName(), R.layout.widget_today_course_row);
            row.setInt(R.id.course_row_card, "setBackgroundResource", CARD_DRAWABLES[idx]);
            row.setInt(R.id.course_row_bar, "setBackgroundResource", BAR_DRAWABLES[idx]);
            row.setTextViewText(R.id.course_row_name, item.name);
            String timeLabel = item.timeText.isEmpty()
                    ? (item.startPeriod + "-" + item.endPeriod + "节")
                    : item.timeText;
            row.setTextViewText(R.id.course_row_time, timeLabel);
            row.setTextViewText(R.id.course_row_room, item.room.isEmpty()
                    ? ("第 " + item.startPeriod + "-" + item.endPeriod + " 节")
                    : item.room);
            views.addView(R.id.today_courses_container, row);
        }

        if (todayList.size() > maxRows) {
            views.setViewVisibility(R.id.today_more_hint, View.VISIBLE);
            views.setTextViewText(R.id.today_more_hint, "还有 " + (todayList.size() - maxRows) + " 节课，点此查看全部");
        } else {
            views.setViewVisibility(R.id.today_more_hint, View.GONE);
        }
        return views;
    }

    /** 构建 4x4 整周课表原生 RemoteViews（5 大节 × 5/7 列原生矢量网格） */
    public static RemoteViews buildWeekRemoteViews(Context ctx, int reqCode) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_week_schedule);
        applyAdaptiveBackdrop(ctx, views);
        views.setOnClickPendingIntent(R.id.widget_root, createLaunchIntent(ctx, "schedule", reqCode));

        JSONObject snap = readSnapshot(ctx);
        int currentWeek = snap.optInt("currentWeek", 0);
        int today = todayWeekday1To7();
        List<CourseItem> courses = parseCourses(snap);

        boolean hasWeekendCourse = false;
        for (CourseItem item : courses) {
            if (item.weekday >= 6) {
                hasWeekendCourse = true;
                break;
            }
        }
        int dayCols = (getShowWeekend(ctx) || hasWeekendCourse) ? 7 : 5;

        views.setTextViewText(R.id.week_title, currentWeek > 0 ? ("第 " + currentWeek + " 周课表") : "本周课表");
        views.setTextViewText(R.id.week_meta, WEEKDAY_CN[today] + " · " + courses.size() + " 门");

        // 星期表头
        views.removeAllViews(R.id.week_days_header);
        for (int d = 1; d <= dayCols; d++) {
            RemoteViews dayCell = new RemoteViews(ctx.getPackageName(), R.layout.widget_week_day_header);
            dayCell.setTextViewText(R.id.week_day_text, WEEKDAY_CN[d]);
            if (d == today) {
                dayCell.setInt(R.id.week_day_text, "setBackgroundResource", R.drawable.widget_week_today_pill);
                dayCell.setTextColor(R.id.week_day_text, Color.WHITE);
            } else {
                dayCell.setInt(R.id.week_day_text, "setBackgroundResource", 0);
            }
            views.addView(R.id.week_days_header, dayCell);
        }

        // 将课程映射到 5 大节 × dayCols 矩阵
        CourseItem[][] grid = new CourseItem[5][dayCols];
        for (CourseItem item : courses) {
            if (item.weekday < 1 || item.weekday > dayCols) continue;
            int col = item.weekday - 1;
            int startBlock = Math.max(0, Math.min(4, (item.startPeriod - 1) / 2));
            int endBlock = Math.max(startBlock, Math.min(4, (item.endPeriod - 1) / 2));
            for (int b = startBlock; b <= endBlock; b++) {
                if (grid[b][col] == null) {
                    grid[b][col] = item;
                }
            }
        }

        for (int r = 0; r < 5; r++) {
            int rowId = WEEK_ROW_IDS[r];
            views.removeAllViews(rowId);
            for (int c = 0; c < dayCols; c++) {
                CourseItem item = grid[r][c];
                RemoteViews cell = new RemoteViews(ctx.getPackageName(), R.layout.widget_week_cell);
                if (item != null) {
                    int idx = colorIndex(item.name);
                    cell.setInt(R.id.week_cell_box, "setBackgroundResource", CARD_DRAWABLES[idx]);
                    cell.setTextViewText(R.id.week_cell_name, item.name);
                    if (!item.room.isEmpty()) {
                        cell.setViewVisibility(R.id.week_cell_room, View.VISIBLE);
                        cell.setTextViewText(R.id.week_cell_room, item.room);
                    } else {
                        cell.setViewVisibility(R.id.week_cell_room, View.GONE);
                    }
                } else {
                    cell.setInt(R.id.week_cell_box, "setBackgroundResource", 0);
                    cell.setTextViewText(R.id.week_cell_name, "");
                    cell.setViewVisibility(R.id.week_cell_room, View.GONE);
                }
                views.addView(rowId, cell);
            }
        }

        return views;
    }

    /** 构建 2x2 校园状态小卡原生 RemoteViews */
    public static RemoteViews buildStatusRemoteViews(Context ctx, int reqCode) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_campus_status);
        applyAdaptiveBackdrop(ctx, views);
        views.setOnClickPendingIntent(R.id.widget_root, createLaunchIntent(ctx, "home", reqCode));

        JSONObject snap = readSnapshot(ctx);
        JSONObject exam = snap.optJSONObject("nextExam");
        int todoCount = snap.optInt("chaoxingTodoCount", -1);
        String dormBalance = snap.optString("dormBalance", "").trim();
        String dormRoom = snap.optString("dormRoom", "").trim();

        String examSub = "近期暂无考试";
        String examBadge = "安心";
        if (exam != null && !exam.optString("name", "").trim().isEmpty()) {
            examSub = exam.optString("name", "").trim();
            int days = exam.optInt("daysLeft", -1);
            examBadge = days >= 0 ? (days == 0 ? "今天" : days + "天") : "待考";
        }
        views.setTextViewText(R.id.status_exam_badge, examBadge);
        views.setTextViewText(R.id.status_exam_sub, examSub);

        String todoSub = todoCount < 0 ? "打开同步学习通" : (todoCount == 0 ? "全部已完成" : "有未完成作业/考试");
        String todoBadge = todoCount < 0 ? "未同步" : (todoCount + " 项");
        views.setTextViewText(R.id.status_todo_badge, todoBadge);
        views.setTextViewText(R.id.status_todo_sub, todoSub);

        String elecSub = dormRoom.isEmpty() ? "在我的页绑定寝室" : dormRoom;
        String elecBadge = dormBalance.isEmpty() ? "未查询" : dormBalance;
        views.setTextViewText(R.id.status_elec_badge, elecBadge);
        views.setTextViewText(R.id.status_elec_sub, elecSub);

        return views;
    }
}
