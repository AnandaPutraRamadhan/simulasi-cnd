package id.cnd.simulasi;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

/**
 * Notifikasi HP untuk admin saat ada pengajuan TIF baru (tanpa server, paket gratis Firebase).
 * - Aplikasi terbuka: JavaScript memanggil show() begitu data baru datang.
 * - Aplikasi tertutup: TifJobService memeriksa server tiap ±15 menit (batas minimum Android).
 */
public final class TifNotif {
    static final String CHANNEL = "tif";
    static final String PREFS = "tif_notif";
    static final int JOB_ID = 4101;

    private TifNotif() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "Pengajuan TIF", NotificationManager.IMPORTANCE_HIGH);
                ch.setDescription("Pemberitahuan pengajuan TIF baru untuk admin");
                nm.createNotificationChannel(ch);
            }
        }
    }

    static void show(Context c, String title, String text, int id) { show(c, title, text, id, "tif"); }

    static void show(Context c, String title, String text, int id, String route) {
        ensureChannel(c);
        Intent open = new Intent(c, MainActivity.class);
        open.putExtra("route", route);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, flags);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setAutoCancel(true)
                .setContentIntent(pi);
        try {
            NotificationManagerCompat.from(c).notify(id, b.build());
        } catch (SecurityException e) {
            // izin notifikasi belum diberikan
        }
    }

    /** Simpan data login admin dan jadwalkan pemeriksaan latar belakang. */
    static void start(Context c, String apiKey, String projectId, String refreshToken, long lastT) {
        SharedPreferences.Editor e = prefs(c).edit()
                .putString("apiKey", apiKey)
                .putString("projectId", projectId)
                .putString("refreshToken", refreshToken);
        if (lastT > prefs(c).getLong("lastT", 0)) e.putLong("lastT", lastT);
        e.apply();
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == JOB_ID) return; // sudah terjadwal
        JobInfo info = new JobInfo.Builder(JOB_ID, new ComponentName(c, TifJobService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build();
        js.schedule(info);
    }

    static void stop(Context c) {
        prefs(c).edit().clear().apply();
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js != null) js.cancel(JOB_ID);
    }

    static void setLastT(Context c, long t) {
        if (t > prefs(c).getLong("lastT", 0)) prefs(c).edit().putLong("lastT", t).apply();
    }
}
