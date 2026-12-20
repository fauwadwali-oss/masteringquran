package com.nusratwaliventures.masteringquran;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/** The portion to read after this prayer. Tapping opens it. */
public class ReadingWidget extends DayWidget {

    private static final int[] DOTS = { R.id.read_dot_0, R.id.read_dot_1, R.id.read_dot_2, R.id.read_dot_3, R.id.read_dot_4 };

    static void update(Context context, AppWidgetManager manager, int id) {
        DayData data = DayData.load(context);
        JSONObject plan = data.json.optJSONObject("plan");
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.reading_widget);
        views.setOnClickPendingIntent(R.id.day_root, DayData.open(context, plan == null ? 11 : 12, plan == null ? "today" : "continue"));
        views.setViewVisibility(R.id.day_message, plan == null ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.day_content, plan == null ? View.GONE : View.VISIBLE);
        if (plan != null) fill(views, data, plan);
        manager.updateAppWidget(id, views);
    }

    private static void fill(RemoteViews views, DayData data, JSONObject plan) {
        long now = System.currentTimeMillis();
        JSONObject day = data.day(now);
        List<String> chosen = DayData.strings(plan.optJSONArray("prayers"));
        List<String> done = day == null || plan.optString("day").equals(day.optString("d")) ? DayData.strings(plan.optJSONArray("done")) : new ArrayList<>();
        // The latest chosen prayer that has come in, if its portion is unread; then the next one today.
        String open = null;
        String upcoming = null;
        for (String prayer : DayData.PRAYERS) {
            if (!chosen.contains(prayer)) continue;
            long at = DayData.at(day, prayer);
            // No such time that day, in the far north.
            if (day != null && at == 0) continue;
            if (day == null) {
                if (open == null && !done.contains(prayer)) open = prayer;
            } else if (at <= now) open = prayer;
            else if (upcoming == null) upcoming = prayer;
        }
        if (open != null && done.contains(open)) open = null;
        boolean complete = open == null && upcoming == null;
        String kicker = complete
            ? "That’s today’s reading"
            : day == null ? "Your reading" : open != null ? "A little after " + DayData.name(open) : "Next, after " + DayData.name(upcoming);
        views.setTextViewText(R.id.read_kicker, kicker);
        views.setTextViewText(R.id.read_title, (complete ? "Next, " : "") + plan.optString("title"));
        views.setTextViewText(R.id.read_detail, plan.optString("detail"));
        String focus = open != null ? open : upcoming;
        for (int i = 0; i < DOTS.length; i++) {
            String prayer = DayData.PRAYERS.get(i);
            boolean read = done.contains(prayer);
            views.setViewVisibility(DOTS[i], chosen.contains(prayer) ? View.VISIBLE : View.GONE);
            views.setImageViewResource(DOTS[i], read ? R.drawable.widget_dot_read : prayer.equals(focus) ? R.drawable.widget_dot_now : R.drawable.widget_dot);
            views.setContentDescription(DOTS[i], DayData.name(prayer) + (read ? ", read" : ""));
        }
    }
}
