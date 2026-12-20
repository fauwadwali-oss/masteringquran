package com.nusratwaliventures.masteringquran;

import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Small things the web part of the app cannot do: hand data to the widgets, and quiet the phone for prayer. */
@CapacitorPlugin(name = "AppExtras")
public class AppExtrasPlugin extends Plugin {

    @Override
    public void load() {
        // If the timer was held back or lost, put the sound back now or set it again.
        Quiet.check(getContext());
    }

    @Override
    protected void handleOnResume() {
        Quiet.check(getContext());
    }

    @PluginMethod
    public void saveWidgets(PluginCall call) {
        Context context = getContext();
        context.getSharedPreferences(DayData.STORE, Context.MODE_PRIVATE).edit().putString("widgets", call.getString("data", "")).commit();
        DayData.updateAll(context);
        call.resolve();
    }

    @PluginMethod
    public void quietStatus(PluginCall call) {
        Quiet.endIfDue(getContext());
        call.resolve(status());
    }

    private JSObject status() {
        return new JSObject().put("allowed", Quiet.allowed(getContext())).put("until", Quiet.until(getContext()));
    }

    /** Opens the phone's list of apps that may use Do Not Disturb. */
    @PluginMethod
    public void openQuietAccess(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS));
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open settings", e);
        }
    }

    @PluginMethod
    public void startQuiet(PluginCall call) {
        int minutes = Math.max(5, Math.min(60, call.getInt("minutes", 20)));
        Quiet.start(getContext(), minutes);
        call.resolve(status());
    }

    @PluginMethod
    public void endQuiet(PluginCall call) {
        Quiet.end(getContext());
        call.resolve(status());
    }
}
