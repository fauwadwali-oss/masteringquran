package com.nusratwaliventures.masteringquran;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;

/**
 * Do Not Disturb for the length of a prayer. Alarms still ring. The phone's earlier setting comes
 * back at the end, and only if nobody changed it in the meantime.
 */
public class Quiet extends BroadcastReceiver {

    private static final String TAG = "Quiet";
    private static final String ACTION_END = "com.nusratwaliventures.masteringquran.QUIET_END";
    private static final int OURS = NotificationManager.INTERRUPTION_FILTER_ALARMS;
    private static final long MINUTE = 60_000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        // The timer, or a restart of the phone, which clears timers.
        if (ACTION_END.equals(intent.getAction())) endIfDue(context);
        else if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) && until(context) > 0) end(context);
    }

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("quiet", Context.MODE_PRIVATE);
    }

    private static NotificationManager notifications(Context context) {
        return (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
    }

    static boolean allowed(Context context) {
        return notifications(context).isNotificationPolicyAccessGranted();
    }

    /** When the quiet ends, or 0 when the phone is not quiet because of us. */
    static long until(Context context) {
        return store(context).getLong("until", 0);
    }

    static void start(Context context, int minutes) {
        if (!allowed(context)) return;
        NotificationManager manager = notifications(context);
        int before = manager.getCurrentInterruptionFilter();
        long end = System.currentTimeMillis() + minutes * MINUTE;
        SharedPreferences.Editor edit = store(context).edit().putLong("until", end);
        // Started twice: keep the setting from before the first time.
        if (until(context) == 0) edit.putInt("before", before);
        edit.commit();
        manager.setInterruptionFilter(OURS);
        schedule(context, end);
    }

    static void endIfDue(Context context) {
        long until = until(context);
        if (until > 0 && System.currentTimeMillis() >= until - 2000) end(context);
    }

    /** On opening the app. Force-stopping it clears its timers, so they are set again. */
    static void check(Context context) {
        endIfDue(context);
        long until = until(context);
        if (until > 0) schedule(context, until);
    }

    static void end(Context context) {
        long until = until(context);
        if (until == 0) return;
        int before = store(context).getInt("before", NotificationManager.INTERRUPTION_FILTER_ALL);
        store(context).edit().clear().commit();
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        for (int code = 1; code <= 2; code++) alarms.cancel(timer(context, code));
        NotificationManager manager = notifications(context);
        if (!allowed(context) || manager.getCurrentInterruptionFilter() != OURS) return;
        manager.setInterruptionFilter(before == NotificationManager.INTERRUPTION_FILTER_UNKNOWN ? NotificationManager.INTERRUPTION_FILTER_ALL : before);
    }

    private static PendingIntent timer(Context context, int code) {
        Intent intent = new Intent(context, Quiet.class).setAction(ACTION_END);
        return PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // Two ordinary timers rather than the "Alarms and reminders" permission: one that arrives within
    // ten minutes when the phone is in use, one that also arrives while it sleeps. The first one ends it.
    private static void schedule(Context context, long end) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        try {
            alarms.setWindow(AlarmManager.RTC_WAKEUP, end, 10 * MINUTE, timer(context, 1));
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, timer(context, 2));
        } catch (RuntimeException e) {
            Log.w(TAG, "Could not set the timer", e);
            end(context);
        }
    }
}
