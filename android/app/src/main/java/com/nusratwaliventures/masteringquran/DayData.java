package com.nusratwaliventures.masteringquran;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.util.Log;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * What the app leaves for its widgets: prayer times for the coming weeks and the reading plan.
 * The widgets only read it, so they work without a connection and after a restart.
 */
final class DayData {

    static final String STORE = "day_widgets";
    static final List<String> PRAYERS = Arrays.asList("fajr", "dhuhr", "asr", "maghrib", "isha");
    private static final String[] NAMES = { "Fajr", "Dhuhr", "Asr", "Maghrib", "Isha" };
    private static final Class<?>[] WIDGETS = { NextPrayerWidget.class, ReadingWidget.class };

    final JSONObject json;
    private final JSONArray times;

    private DayData(JSONObject json) {
        this.json = json;
        times = json.optJSONArray("times") == null ? new JSONArray() : json.optJSONArray("times");
    }

    static DayData load(Context context) {
        try {
            return new DayData(new JSONObject(context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString("widgets", "{}")));
        } catch (Exception e) {
            return new DayData(new JSONObject());
        }
    }

    static String name(String prayer) {
        int i = PRAYERS.indexOf(prayer);
        return i < 0 ? "" : NAMES[i];
    }

    boolean hasTimes() {
        return times.length() > 0;
    }

    static long at(JSONObject row, String prayer) {
        JSONObject t = row == null ? null : row.optJSONObject("t");
        return t == null ? 0 : t.optLong(prayer, 0);
    }

    /** The reading day a moment belongs to. It turns at Fajr, so after midnight is still Isha's day. */
    JSONObject day(long now) {
        JSONObject found = null;
        for (int i = 0; i < times.length(); i++) {
            JSONObject row = times.optJSONObject(i);
            long fajr = at(row, "fajr");
            if (fajr > 0 && fajr <= now) found = row;
        }
        return found;
    }

    static final class Next {
        String prayer;
        long at;
        JSONObject row;
    }

    Next next(long now) {
        for (int i = 0; i < times.length(); i++) {
            JSONObject row = times.optJSONObject(i);
            for (String prayer : PRAYERS) {
                long at = at(row, prayer);
                if (at <= now) continue;
                Next next = new Next();
                next.prayer = prayer;
                next.at = at;
                next.row = row;
                return next;
            }
        }
        return null;
    }

    String clock(long at, boolean small) {
        SimpleDateFormat format = new SimpleDateFormat(json.optBoolean("hour12", true) ? (small ? "h:mm" : "h:mm a") : "HH:mm", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone(json.optString("timeZone", TimeZone.getDefault().getID())));
        return format.format(new Date(at));
    }

    static List<String> strings(JSONArray array) {
        List<String> out = new ArrayList<>();
        if (array != null) for (int i = 0; i < array.length(); i++) out.add(array.optString(i));
        return out;
    }

    static PendingIntent open(Context context, int code, String path) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("masteringquran://open/" + path), context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        boolean any = false;
        for (Class<?> widget : WIDGETS) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, widget));
            for (int id : ids) {
                any = true;
                if (widget == NextPrayerWidget.class) NextPrayerWidget.update(context, manager, id);
                else ReadingWidget.update(context, manager, id);
            }
        }
        if (any) schedule(context);
    }

    /** Both widgets change when a prayer comes in. A sleeping phone shows no widget, so this never wakes it. */
    private static void schedule(Context context) {
        Next next = load(context).next(System.currentTimeMillis());
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (next == null || alarms == null) return;
        Intent intent = new Intent(context, NextPrayerWidget.class).setAction(DayWidget.ACTION_REFRESH);
        PendingIntent refresh = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC, next.at + 2000, refresh);
        } catch (RuntimeException e) {
            Log.w("DayWidgets", "Could not schedule the next update", e);
        }
    }
}
