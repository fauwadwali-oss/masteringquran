package com.nusratwaliventures.masteringquran;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShareFilePlugin.class);
        registerPlugin(ArabicSpeechPlugin.class);
        registerPlugin(AudioDownloadsPlugin.class);
        registerPlugin(AppExtrasPlugin.class);
        super.onCreate(savedInstanceState);
        // Draw behind the system bars on every Android version, not only 15+.
        // Must run after super.onCreate: BridgeActivity swaps the splash theme there, and touching
        // the window earlier installs the decor with the splash theme's action bar.
        // Capacitor's SystemBars plugin passes the insets to the page (env(safe-area-inset-*)).
        EdgeToEdge.enable(this);
    }
}
