package com.nusratwaliventures.masteringquran;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;

/** The next prayer for the reader's city, with the time left. */
public class NextPrayerWidget extends DayWidget {

    private static final int[] NAMES = { R.id.day_name_0, R.id.day_name_1, R.id.day_name_2, R.id.day_name_3, R.id.day_name_4 };
    private static final int[] TIMES = { R.id.day_time_0, R.id.day_time_1, R.id.day_time_2, R.id.day_time_3, R.id.day_time_4 };

    static void update(Context context, AppWidgetManager manager, int id) {
        DayData data = DayData.load(context);
        long now = System.currentTimeMillis();
        DayData.Next next = data.next(now);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.next_prayer_widget);
        views.setOnClickPendingIntent(R.id.day_root, DayData.open(context, 10, "prayer-times"));
        views.setViewVisibility(R.id.day_message, next == null ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.day_content, next == null ? View.GONE : View.VISIBLE);
        if (next == null) {
            views.setTextViewText(R.id.day_message, context.getString(data.hasTimes() ? R.string.widget_refresh : R.string.widget_city));
        } else {
            views.setTextViewText(R.id.day_place, data.json.optString("place"));
            views.setTextViewText(R.id.day_next, context.getString(R.string.widget_next, DayData.name(next.prayer), data.clock(next.at, false)));
            views.setChronometerCountDown(R.id.day_left, true);
            views.setChronometer(R.id.day_left, SystemClock.elapsedRealtime() + next.at - now, "in %s", true);
            int height = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
            int width = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
            views.setViewVisibility(R.id.day_row, (height == 0 || height >= 125) && width >= 220 ? View.VISIBLE : View.GONE);
            for (int i = 0; i < NAMES.length; i++) {
                String prayer = DayData.PRAYERS.get(i);
                int color = context.getColor(prayer.equals(next.prayer) ? R.color.widget_mint : R.color.widget_text);
                views.setTextViewText(NAMES[i], DayData.name(prayer));
                views.setTextViewText(TIMES[i], DayData.at(next.row, prayer) == 0 ? "" : data.clock(DayData.at(next.row, prayer), true));
                views.setTextColor(NAMES[i], color);
                views.setTextColor(TIMES[i], color);
            }
        }
        manager.updateAppWidget(id, views);
    }
}
