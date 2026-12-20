package com.nusratwaliventures.masteringquran;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Shared by the widgets that follow the day: they refresh together. */
public abstract class DayWidget extends AppWidgetProvider {

    /** Sent to our own receiver only (explicit intent), when a prayer comes in. */
    static final String ACTION_REFRESH = "com.nusratwaliventures.masteringquran.DAY_WIDGET_REFRESH";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        DayData.updateAll(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        DayData.updateAll(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (ACTION_REFRESH.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) DayData.updateAll(context);
        else super.onReceive(context, intent);
    }
}
