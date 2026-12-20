package com.nusratwaliventures.masteringquran;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.StatFs;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Recitations saved on the phone. Android's own DownloadManager fetches them, so they carry on when
 * the app is closed. Finished files move into the app's private, not backed up, storage.
 */
@CapacitorPlugin(name = "AudioDownloads")
public class AudioDownloadsPlugin extends Plugin {

    private static final String TAG = "AudioDownloads";
    private static final String PARTS = "audio-parts";
    private static final long TICK = 1000;

    private HandlerThread thread;
    private Handler worker;
    private boolean ticking;

    @Override
    public void load() {
        thread = new HandlerThread("audio-downloads");
        thread.start();
        worker = new Handler(thread.getLooper());
    }

    @Override
    protected void handleOnDestroy() {
        thread.quitSafely();
    }

    private static boolean isId(String id) {
        return id != null && id.matches("[0-9]+-[0-9]+");
    }

    /** Download id from DownloadManager for each recitation; -1 when it failed. */
    private SharedPreferences asked() {
        return getContext().getSharedPreferences("audio_downloads", Context.MODE_PRIVATE);
    }

    private DownloadManager manager() {
        return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    private File folder() {
        File dir = new File(getContext().getNoBackupFilesDir(), "audio");
        if (!dir.isDirectory() && !dir.mkdirs()) Log.w(TAG, "No folder for audio");
        return dir;
    }

    private File audio(String id) {
        return new File(folder(), id + ".mp3");
    }

    private File meta(String id) {
        return new File(folder(), id + ".json");
    }

    private interface Work {
        void run() throws Exception;
    }

    private void work(PluginCall call, Work body) {
        worker.post(() -> {
            try {
                body.run();
            } catch (Exception e) {
                call.reject("Could not save on this phone", e);
            }
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        String id = call.getString("id");
        String url = call.getString("url", "");
        if (!isId(id) || !url.startsWith("https://")) {
            call.reject("Bad download");
            return;
        }
        work(call, () -> {
            stop(id);
            write(meta(id), call.getString("meta", "{}"));
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url))
                .setTitle(call.getString("title", "Recitation"))
                .setDescription("Mastering Quran")
                .setMimeType("audio/mpeg")
                .setAllowedOverMetered(!call.getBoolean("wifiOnly", true))
                .setAllowedOverRoaming(false)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                .setDestinationInExternalFilesDir(getContext(), PARTS, id + ".mp3");
            asked().edit().putLong(id, manager().enqueue(request)).apply();
            call.resolve();
            notifyListeners("change", state());
            tick();
        });
    }

    /** Forgets an unfinished download and its partial file. */
    private void stop(String id) {
        long number = asked().getLong(id, -1);
        if (number >= 0) manager().remove(number);
        asked().edit().remove(id).apply();
        File dir = getContext().getExternalFilesDir(PARTS);
        // DownloadManager never replaces a file: it would save "7-67-1.mp3" next to it.
        if (dir != null) new File(dir, id + ".mp3").delete();
    }

    private static List<String> ids(PluginCall call) throws Exception {
        List<String> out = new ArrayList<>();
        JSArray array = call.getArray("ids", new JSArray());
        for (int i = 0; i < array.length(); i++) if (isId(array.optString(i))) out.add(array.optString(i));
        return out;
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        work(call, () -> {
            for (String id : ids(call)) stop(id);
            call.resolve();
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        work(call, () -> {
            for (String id : ids(call)) {
                stop(id);
                audio(id).delete();
                meta(id).delete();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        work(call, () -> {
            call.resolve(state());
            tick();
        });
    }

    @PluginMethod
    public void meta(PluginCall call) {
        String id = call.getString("id");
        if (!isId(id)) {
            call.reject("Not found");
            return;
        }
        work(call, () -> {
            try (InputStream in = new FileInputStream(meta(id))) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                copy(in, out);
                call.resolve(new JSObject().put("meta", new String(out.toByteArray(), StandardCharsets.UTF_8)));
            }
        });
    }

    /** While something is downloading and the app is open, reports progress every second. */
    private void tick() {
        if (ticking || !active()) return;
        ticking = true;
        worker.postDelayed(
            () -> {
                ticking = false;
                try {
                    notifyListeners("change", state());
                    tick();
                } catch (RuntimeException e) {
                    Log.w(TAG, "Could not read downloads", e);
                }
            },
            TICK
        );
    }

    private boolean active() {
        for (Object number : asked().getAll().values()) if (number instanceof Long && (Long) number >= 0) return true;
        return false;
    }

    private JSObject state() {
        Map<Long, String> open = new HashMap<>();
        Map<String, JSObject> items = new HashMap<>();
        for (Map.Entry<String, ?> entry : asked().getAll().entrySet()) {
            if (!(entry.getValue() instanceof Long)) continue;
            long number = (Long) entry.getValue();
            if (number >= 0) open.put(number, entry.getKey());
            else items.put(entry.getKey(), item(entry.getKey(), "failed", 0, 0));
        }
        if (!open.isEmpty()) {
            long[] numbers = new long[open.size()];
            int n = 0;
            for (Long number : open.keySet()) numbers[n++] = number;
            try (Cursor c = manager().query(new DownloadManager.Query().setFilterById(numbers))) {
                while (c != null && c.moveToNext()) {
                    String id = open.remove(c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_ID)));
                    int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    long bytes = Math.max(0, c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
                    long total = Math.max(0, c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
                    if (status == DownloadManager.STATUS_SUCCESSFUL) {
                        if (!keep(id, total)) items.put(id, fail(id));
                    } else if (status == DownloadManager.STATUS_FAILED) {
                        items.put(id, fail(id));
                    } else {
                        items.put(id, item(id, status == DownloadManager.STATUS_RUNNING ? "running" : "waiting", bytes, total));
                    }
                }
            }
            // Cancelled from the notification, or cleared by the system.
            for (String gone : open.values()) if (gone != null && !items.containsKey(gone)) items.put(gone, fail(gone));
        }
        File[] files = folder().listFiles((dir, name) -> name.endsWith(".mp3"));
        if (files != null) for (File file : files) {
            String id = file.getName().replace(".mp3", "");
            items.put(id, item(id, "done", file.length(), file.length()).put("path", "file://" + file.getAbsolutePath()));
        }
        JSArray list = new JSArray();
        for (JSObject item : items.values()) list.put(item);
        return new JSObject().put("items", list).put("free", new StatFs(folder().getPath()).getAvailableBytes());
    }

    private static JSObject item(String id, String state, long bytes, long total) {
        return new JSObject().put("id", id).put("state", state).put("bytes", bytes).put("total", total);
    }

    private JSObject fail(String id) {
        stop(id);
        asked().edit().putLong(id, -1).apply();
        return item(id, "failed", 0, 0);
    }

    /** Checks a finished file and moves it into private storage. */
    private boolean keep(String id, long total) {
        File dir = getContext().getExternalFilesDir(PARTS);
        File part = new File(dir, id + ".mp3");
        File temp = new File(folder(), id + ".part");
        try {
            // A cut-off file is never kept as a recitation.
            if (part.length() < 10_000 || (total > 0 && part.length() != total)) return false;
            try (InputStream in = new FileInputStream(part); FileOutputStream out = new FileOutputStream(temp)) {
                copy(in, out);
                out.getFD().sync();
            }
            if (temp.length() != part.length() || !temp.renameTo(audio(id))) return false;
            stop(id);
            return true;
        } catch (IOException e) {
            Log.w(TAG, "Could not keep " + id, e);
            return false;
        } finally {
            temp.delete();
        }
    }

    private static void write(File file, String text) throws IOException {
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[65_536];
        for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
    }
}
