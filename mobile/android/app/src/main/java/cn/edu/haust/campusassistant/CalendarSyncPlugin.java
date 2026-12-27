package cn.edu.haust.campusassistant;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.AlarmClock;
import android.provider.CalendarContract;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.TimeZone;

@CapacitorPlugin(
    name = "CalendarSync",
    permissions = {
        @Permission(
            alias = "calendar",
            strings = {
                Manifest.permission.READ_CALENDAR,
                Manifest.permission.WRITE_CALENDAR
            }
        )
    }
)
public class CalendarSyncPlugin extends Plugin {

    private static final String ACCOUNT_NAME = "kexiaomiao@haust.local";
    private static final String ACCOUNT_TYPE = CalendarContract.ACCOUNT_TYPE_LOCAL;
    private static final String DEFAULT_CALENDAR_NAME = "科小喵课表与待办";
    private static final int CALENDAR_COLOR = 0xFF2563EB;

    @PluginMethod
    public void syncEvents(PluginCall call) {
        if (getPermissionState("calendar") != PermissionState.GRANTED) {
            requestPermissionForAlias("calendar", call, "calendarSyncPermCallback");
            return;
        }
        performSyncEvents(call);
    }

    @PermissionCallback
    private void calendarSyncPermCallback(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) {
            performSyncEvents(call);
        } else {
            call.reject("未授予系统日历读写权限，无法直接同步；你也可以使用「导出 .ics」手动导入。");
        }
    }

    @PluginMethod
    public void clearCalendar(PluginCall call) {
        if (getPermissionState("calendar") != PermissionState.GRANTED) {
            requestPermissionForAlias("calendar", call, "calendarClearPermCallback");
            return;
        }
        performClearCalendar(call);
    }

    @PermissionCallback
    private void calendarClearPermCallback(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) {
            performClearCalendar(call);
        } else {
            call.reject("未授予系统日历权限");
        }
    }

    @PluginMethod
    public void setSystemAlarm(PluginCall call) {
        Integer hour = call.getInt("hour");
        Integer minute = call.getInt("minute");
        String message = call.getString("message", "科小喵课程提醒");
        if (hour == null || minute == null || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
            call.reject("无效的闹钟时间");
            return;
        }
        try {
            Intent intent = new Intent(AlarmClock.ACTION_SET_ALARM);
            intent.putExtra(AlarmClock.EXTRA_HOUR, hour);
            intent.putExtra(AlarmClock.EXTRA_MINUTES, minute);
            intent.putExtra(AlarmClock.EXTRA_MESSAGE, message);
            boolean skipUi = Boolean.TRUE.equals(call.getBoolean("skipUi", false));
            intent.putExtra(AlarmClock.EXTRA_SKIP_UI, skipUi);

            JSArray daysArr = call.getArray("days");
            if (daysArr != null && daysArr.length() > 0) {
                ArrayList<Integer> alarmDays = new ArrayList<>();
                for (int i = 0; i < daysArr.length(); i++) {
                    int d = daysArr.optInt(i, -1);
                    if (d >= 1 && d <= 7) {
                        alarmDays.add(d);
                    }
                }
                if (!alarmDays.isEmpty()) {
                    intent.putExtra(AlarmClock.EXTRA_DAYS, alarmDays);
                }
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("无法唤起系统闹钟：" + e.getMessage());
        }
    }

    @PluginMethod
    public void shareIcsFile(PluginCall call) {
        String fileName = call.getString("fileName", "kexiaomiao-schedule.ics");
        String content = call.getString("content", "");
        if (content == null || content.isEmpty()) {
            call.reject("ICS 内容为空");
            return;
        }
        try {
            File dir = new File(getContext().getCacheDir(), "exports");
            if (!dir.exists()) {
                dir.mkdirs();
            }
            String safeName = fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
            if (!safeName.endsWith(".ics")) {
                safeName += ".ics";
            }
            File out = new File(dir, safeName);
            try (FileOutputStream fos = new FileOutputStream(out)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(
                getContext(),
                getContext().getPackageName() + ".fileprovider",
                out
            );
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("text/calendar");
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.putExtra(Intent.EXTRA_SUBJECT, "科小喵课表与待办日历");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

            Intent chooser = Intent.createChooser(intent, "导入到系统日历或分享 .ics");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);

            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("fileName", safeName);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("导出 .ics 失败：" + e.getMessage());
        }
    }

    private void performSyncEvents(PluginCall call) {
        JSArray events = call.getArray("events");
        String calendarName = call.getString("calendarName", DEFAULT_CALENDAR_NAME);
        if (events == null) {
            call.reject("缺少日程数据");
            return;
        }
        try {
            ContentResolver cr = getContext().getContentResolver();
            long calId = findOrCreateLocalCalendar(cr, calendarName);
            if (calId < 0) {
                call.reject("无法创建本地「科小喵」日历账户，请改用 .ics 导出");
                return;
            }
            // 清空独立科小喵日历里的旧日程，避免重复
            cr.delete(
                CalendarContract.Events.CONTENT_URI,
                CalendarContract.Events.CALENDAR_ID + "=?",
                new String[]{String.valueOf(calId)}
            );

            String tz = TimeZone.getDefault().getID();
            int inserted = 0;
            for (int i = 0; i < events.length(); i++) {
                JSONObject item = events.optJSONObject(i);
                if (item == null) continue;
                String title = item.optString("title", "").trim();
                long startMs = item.optLong("startMs", 0L);
                long endMs = item.optLong("endMs", 0L);
                if (title.isEmpty() || startMs <= 0L || endMs <= startMs) continue;

                ContentValues ev = new ContentValues();
                ev.put(CalendarContract.Events.CALENDAR_ID, calId);
                ev.put(CalendarContract.Events.TITLE, title);
                ev.put(CalendarContract.Events.DESCRIPTION, item.optString("description", ""));
                ev.put(CalendarContract.Events.EVENT_LOCATION, item.optString("location", ""));
                ev.put(CalendarContract.Events.DTSTART, startMs);
                ev.put(CalendarContract.Events.DTEND, endMs);
                ev.put(CalendarContract.Events.EVENT_TIMEZONE, tz);

                Uri insertedUri = cr.insert(CalendarContract.Events.CONTENT_URI, ev);
                if (insertedUri != null) {
                    inserted++;
                    int reminderMinutes = item.optInt("reminderMinutes", 15);
                    if (reminderMinutes >= 0) {
                        long eventId = ContentUris.parseId(insertedUri);
                        ContentValues rem = new ContentValues();
                        rem.put(CalendarContract.Reminders.EVENT_ID, eventId);
                        rem.put(CalendarContract.Reminders.MINUTES, reminderMinutes);
                        rem.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
                        cr.insert(CalendarContract.Reminders.CONTENT_URI, rem);
                    }
                }
            }

            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("calendarId", calId);
            ret.put("inserted", inserted);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("写入系统日历失败：" + e.getMessage());
        }
    }

    private void performClearCalendar(PluginCall call) {
        try {
            ContentResolver cr = getContext().getContentResolver();
            long calId = findLocalCalendarId(cr);
            int deleted = 0;
            if (calId >= 0) {
                deleted = cr.delete(
                    CalendarContract.Events.CONTENT_URI,
                    CalendarContract.Events.CALENDAR_ID + "=?",
                    new String[]{String.valueOf(calId)}
                );
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("deleted", deleted);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("清理日历失败：" + e.getMessage());
        }
    }

    private long findLocalCalendarId(ContentResolver cr) {
        String[] projection = new String[]{CalendarContract.Calendars._ID};
        String selection = CalendarContract.Calendars.ACCOUNT_NAME + "=? AND "
            + CalendarContract.Calendars.ACCOUNT_TYPE + "=?";
        try (Cursor cursor = cr.query(
            CalendarContract.Calendars.CONTENT_URI,
            projection,
            selection,
            new String[]{ACCOUNT_NAME, ACCOUNT_TYPE},
            null
        )) {
            if (cursor != null && cursor.moveToFirst()) {
                return cursor.getLong(0);
            }
        }
        return -1L;
    }

    private long findOrCreateLocalCalendar(ContentResolver cr, String displayName) {
        long existing = findLocalCalendarId(cr);
        if (existing >= 0) return existing;

        ContentValues values = new ContentValues();
        values.put(CalendarContract.Calendars.ACCOUNT_NAME, ACCOUNT_NAME);
        values.put(CalendarContract.Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE);
        values.put(CalendarContract.Calendars.NAME, "kexiaomiao_schedule");
        values.put(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, displayName);
        values.put(CalendarContract.Calendars.CALENDAR_COLOR, CALENDAR_COLOR);
        values.put(CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.CAL_ACCESS_OWNER);
        values.put(CalendarContract.Calendars.OWNER_ACCOUNT, ACCOUNT_NAME);
        values.put(CalendarContract.Calendars.VISIBLE, 1);
        values.put(CalendarContract.Calendars.SYNC_EVENTS, 1);
        values.put(CalendarContract.Calendars.CALENDAR_TIME_ZONE, TimeZone.getDefault().getID());

        Uri syncUri = CalendarContract.Calendars.CONTENT_URI.buildUpon()
            .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_NAME, ACCOUNT_NAME)
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_TYPE, ACCOUNT_TYPE)
            .build();

        Uri created = cr.insert(syncUri, values);
        return created != null ? ContentUris.parseId(created) : -1L;
    }
}
