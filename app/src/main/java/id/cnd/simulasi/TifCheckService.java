package id.cnd.simulasi;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.webkit.CookieManager;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Mengambil hasil TIF dari calc.capbnk.net di latar belakang setelah admin menekan SAVE
 * (halaman Capital boleh ditutup). Memakai cookie sesi WebView admin; password tidak disimpan.
 * Hasil disimpan sebagai file JSON lalu diambil halaman aplikasi (Android.capitalResults()).
 */
public class TifCheckService extends Service {
    static final String BASE = "https://calc.capbnk.net";
    static final String CH = "tifcheck";
    static final int NID = 4201;
    static final int MAX_TRIES = 20;          // ±5 menit
    static final long EVERY = 15000;
    private static volatile boolean running = false;

    static class Expired extends Exception { }

    // ===== antrean =====
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("tif_check", Context.MODE_PRIVATE); }
    static synchronized JSONArray queue(Context c) {
        try { return new JSONArray(prefs(c).getString("q", "[]")); } catch (Exception e) { return new JSONArray(); }
    }
    static synchronized void saveQueue(Context c, JSONArray q) { prefs(c).edit().putString("q", q.toString()).apply(); }
    static int queueSize(Context c) { return queue(c).length(); }

    static synchronized void enqueue(Context c, String tifId, String nama, String nip, String mitra) {
        JSONArray q = queue(c), out = new JSONArray();
        for (int i = 0; i < q.length(); i++) { JSONObject o = q.optJSONObject(i); if (o != null && !tifId.equals(o.optString("tifId"))) out.put(o); }
        try {
            JSONObject j = new JSONObject();
            j.put("tifId", tifId); j.put("nama", nama); j.put("nip", nip); j.put("mitra", mitra); j.put("tries", 0); j.put("err", 0);
            out.put(j);
        } catch (Exception ignored) { }
        saveQueue(c, out);
        Intent i = new Intent(c, TifCheckService.class);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    // ===== hasil =====
    static File resDir(Context c) { File d = new File(c.getFilesDir(), "capres"); if (!d.exists()) d.mkdirs(); return d; }
    static boolean hasResults(Context c) { String[] l = resDir(c).list(); return l != null && l.length > 0; }
    static synchronized JSONArray takeResults(Context c) {
        JSONArray a = new JSONArray();
        File[] fs = resDir(c).listFiles();
        if (fs == null) return a;
        for (File f : fs) {
            try (InputStream in = new java.io.FileInputStream(f)) {
                ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n;
                while ((n = in.read(b)) > 0) o.write(b, 0, n);
                a.put(new JSONObject(o.toString("UTF-8")));
            } catch (Exception ignored) { }
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
        return a;
    }
    static synchronized void putResult(Context c, JSONObject r) {
        try (FileOutputStream o = new FileOutputStream(new File(resDir(c), r.optString("tifId", "x") + "_" + System.currentTimeMillis() + ".json"))) {
            o.write(r.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
        MainActivity m = MainActivity.LIVE.get();
        if (m != null) m.pingCapital();
    }

    // ===== layanan =====
    @Override public IBinder onBind(Intent i) { return null; }

    private Notification progress(int n) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null && nm.getNotificationChannel(CH) == null)
                nm.createNotificationChannel(new NotificationChannel(CH, "Mengambil hasil TIF", NotificationManager.IMPORTANCE_LOW));
        }
        return new NotificationCompat.Builder(this, CH).setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Mengambil hasil TIF (" + n + ")")
                .setContentText("Memeriksa Report TIF di Capital tiap 15 detik")
                .setOngoing(true).setOnlyAlertOnce(true).build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification n = progress(Math.max(1, queueSize(this)));
        if (Build.VERSION.SDK_INT >= 29) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        else startForeground(NID, n);
        if (!running) { running = true; new Thread(this::loop).start(); }
        return START_NOT_STICKY;
    }

    private void loop() {
        try {
            while (true) {
                JSONArray q = queue(this);
                if (q.length() == 0) break;
                JSONArray keep = new JSONArray();
                for (int i = 0; i < q.length(); i++) {
                    JSONObject j = q.optJSONObject(i);
                    if (j != null && !process(j)) keep.put(j);
                }
                // gabungkan dengan antrean terbaru (bisa bertambah selama proses)
                JSONArray now = queue(this), merged = new JSONArray();
                for (int i = 0; i < now.length(); i++) {
                    JSONObject o = now.optJSONObject(i); if (o == null) continue;
                    JSONObject k = find(keep, o.optString("tifId")), was = find(q, o.optString("tifId"));
                    if (k != null) merged.put(k); else if (was == null) merged.put(o);
                }
                saveQueue(this, merged);
                if (merged.length() == 0) break;
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(NID, progress(merged.length()));
                Thread.sleep(EVERY);
            }
        } catch (InterruptedException ignored) {
        } finally {
            running = false;
            if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE); else stopForeground(true);
            stopSelf();
        }
    }

    /** Android 15+: batas 6 jam per hari untuk layanan dataSync habis. Harus berhenti, kalau tidak aplikasi ditutup paksa. */
    @Override
    public void onTimeout(int startId, int fgsType) { stopSelf(); }

    private static JSONObject find(JSONArray a, String id) {
        for (int i = 0; i < a.length(); i++) { JSONObject o = a.optJSONObject(i); if (o != null && id.equals(o.optString("tifId"))) return o; }
        return null;
    }

    /** @return true bila pekerjaan selesai (hasil sudah disimpan). */
    private boolean process(JSONObject j) {
        String tifId = j.optString("tifId"), nama = j.optString("nama"), nip = j.optString("nip");
        int tries = j.optInt("tries") + 1;
        try { j.put("tries", tries); } catch (Exception ignored) { }
        try {
            JSONObject row = findRow(nip, j.optString("mitra"));
            if (row != null && row.optString("StatusPersetujuan").toLowerCase(Locale.ROOT).contains("approved")) {
                JSONArray files = capture(row.optString("ReffId"));
                String fu = null, eu = null, fn = null, en = null;
                for (int i = 0; i < files.length(); i++) {
                    JSONObject f = files.optJSONObject(i); if (f == null) continue;
                    String t = f.optString("Text").toLowerCase(Locale.ROOT);
                    if (t.startsWith("flagging")) { fu = f.optString("Id"); fn = f.optString("Text"); }
                    if (t.startsWith("estimasi")) { eu = f.optString("Id"); en = f.optString("Text"); }
                }
                // v1.4.3: capture tidak muncul setelah 2 cek berturut-turut → kirim data kolom saja
                int noImg = (fu == null || eu == null) ? j.optInt("noImg") + 1 : 0;
                try { j.put("noImg", noImg); } catch (Exception ignored) { }
                if ((fu != null && eu != null) || noImg >= 2) {
                    JSONObject r = new JSONObject();
                    r.put("mode", "tif"); r.put("tifId", tifId); r.put("ok", true); r.put("bg", true); r.put("nip", nip);
                    r.put("reffId", row.optString("ReffId")); r.put("statusTif", row.optString("StatusTif"));
                    String est = row.optString("Gaji"); if (est.isEmpty()) est = row.optString("EstimasiTHT");
                    r.put("estimasi", est); r.put("tmt", row.optString("TMTPensiun")); r.put("instansi", row.optString("InstansiJuruBayar"));
                    r.put("persetujuan", row.optString("StatusPersetujuan")); r.put("disetujui", row.optString("DisetujuiTanggal"));
                    r.put("disetujuiOleh", row.optString("DisetujuiOleh"));
                    r.put("notFound", notFound(row));
                    if (fu != null && eu != null) {
                        r.put("flagName", fn); r.put("estName", en);
                        try { r.put("flagImg", CapitalActivity.fetchJpeg(fu)); r.put("estImg", CapitalActivity.fetchJpeg(eu)); }
                        catch (Exception e) { r.put("imgErr", String.valueOf(e.getMessage())); }
                    } else r.put("noImg", true);
                    putResult(this, r);
                    boolean tanpa = r.has("noImg") || r.has("imgErr");
                    TifNotif.show(this, "Hasil TIF " + nama + (tanpa ? ": data siap" : " siap dicek"), r.optBoolean("notFound") ? "Perlu dicek: data tidak ditemukan di Capital" : tanpa ? "Gambar TIF tidak tersedia · data kolom bisa dikirim ke staff" : "Status: Siap dikirim · ketuk untuk membuka", 5000 + Math.abs(tifId.hashCode() % 1000), "tifd/" + tifId);
                    return true;
                }
            }
            if (tries >= MAX_TRIES) return fail(j, "timeout", "Hasil TIF " + nama + " belum keluar", "Buka pengajuan lalu tekan \"Cek hasil lagi\".");
            return false;
        } catch (Expired e) {
            return fail(j, "Sesi Capital habis. Tekan \"Cek hasil lagi\" lalu login.", "Sesi Capital habis", "Hasil TIF " + nama + ": buka pengajuan lalu tekan \"Cek hasil lagi\".");
        } catch (Exception e) {
            int err = j.optInt("err") + 1;
            try { j.put("err", err); } catch (Exception ignored) { }
            if (err >= 3) return fail(j, "Gagal membaca Capital (" + e.getMessage() + "). Tekan \"Cek hasil lagi\".", "Hasil TIF " + nama + " belum bisa diambil", "Buka pengajuan lalu tekan \"Cek hasil lagi\".");
            return false;
        }
    }

    private boolean fail(JSONObject j, String err, String title, String text) {
        try {
            JSONObject r = new JSONObject();
            r.put("mode", "tif"); r.put("tifId", j.optString("tifId")); r.put("ok", false); r.put("bg", true); r.put("phase", "check");
            r.put("nip", j.optString("nip"));
            if ("timeout".equals(err)) r.put("timeout", true); else r.put("err", err);
            putResult(this, r);
            TifNotif.show(this, title, text, 5000 + Math.abs(j.optString("tifId").hashCode() % 1000), "tifd/" + j.optString("tifId"));
        } catch (Exception ignored) { }
        return true;
    }

    private static boolean notFound(JSONObject r) {
        String st = r.optString("StatusTif").trim(), est = r.optString("Gaji") + " " + r.optString("EstimasiTHT"), tmt = r.optString("TMTPensiun").trim();
        return st.isEmpty() || st.toLowerCase(Locale.ROOT).contains("tidak ada status") || est.toLowerCase(Locale.ROOT).contains("tidak ada data") || tmt.matches("^-\\d*$");
    }

    // ===== HTTP ke Capital (cookie sesi WebView) =====
    private static String norm(String s) { return s == null ? "" : s.replaceAll("\\s+", "").toUpperCase(Locale.ROOT); }

    // Report TIF di Capital memakai paging (bawaan 10 baris) dan filter NoTas tidak selalu menyaring di server.
    // NIP diisi di Search tabel (seperti cara manual) supaya baris NIP itu yang dikembalikan Capital.
    private JSONObject findRow(String nip, String mitra) throws Exception {
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        String from = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(System.currentTimeMillis() - 2L * 86400000L));
        String[] cols = {"", "", "ReffId", "NoPensiun", "NamaNasabah", "PerusahaanMitra", "Entitas", "StatusTif", "TMTPensiun", "Gaji", "InstansiJuruBayar", "StatusPersetujuan", "DiajukanOleh", "TanggalDiajukan", "DisetujuiOleh", "DisetujuiTanggal"};
        StringBuilder b = new StringBuilder("draw=1&start=0&length=100&search%5Bvalue%5D=").append(enc(nip))
            .append("&search%5Bregex%5D=false&order%5B0%5D%5Bcolumn%5D=13&order%5B0%5D%5Bdir%5D=desc");
        for (int i = 0; i < cols.length; i++) {
            String p = "columns%5B" + i + "%5D";
            b.append('&').append(p).append("%5Bdata%5D=").append(enc(cols[i])).append('&').append(p).append("%5Bname%5D=")
             .append('&').append(p).append("%5Bsearchable%5D=true&").append(p).append("%5Borderable%5D=").append(cols[i].isEmpty() ? "false" : "true")
             .append('&').append(p).append("%5Bsearch%5D%5Bvalue%5D=&").append(p).append("%5Bsearch%5D%5Bregex%5D=false");
        }
        b.append("&TanggalPengajuanStart=").append(from).append("&TanggalPengajuanEnd=").append(today)
         .append("&NamaDebitur=&Status=All&NoTas=").append(enc(nip)).append("&CompanyMitraId=").append(enc(mitra));
        JSONObject j = post("/Dashboard/TIF/GetDataReportRequest", b.toString());
        JSONArray data = j.optJSONArray("data"); if (data == null) data = j.optJSONArray("Data");
        JSONObject best = null;
        if (data != null) for (int i = 0; i < data.length(); i++) {
            JSONObject r = data.optJSONObject(i);
            if (r != null && norm(r.optString("NoPensiun")).equals(norm(nip)) && (best == null || r.optString("TanggalDiajukan").compareTo(best.optString("TanggalDiajukan")) > 0)) best = r;
        }
        return best;
    }

    private JSONArray capture(String reffId) throws Exception {
        JSONObject j = post("/Dashboard/Template/GetDetailViewCaptureTIF", "ReffId=" + enc(reffId));
        JSONArray f = j.optJSONArray("Files");
        return f == null ? new JSONArray() : f;
    }

    private static String enc(String s) { try { return URLEncoder.encode(s == null ? "" : s, "UTF-8"); } catch (Exception e) { return ""; } }

    private JSONObject post(String path, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(BASE + path).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(15000); c.setReadTimeout(30000);
        c.setRequestMethod("POST"); c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
        c.setRequestProperty("X-Requested-With", "XMLHttpRequest");
        c.setRequestProperty("Accept", "application/json, text/javascript, */*; q=0.01");
        c.setRequestProperty("Referer", BASE + "/Dashboard/Home");
        String ck = CookieManager.getInstance().getCookie(BASE + "/Dashboard/Home");
        if (ck != null) c.setRequestProperty("Cookie", ck);
        try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
        int code = c.getResponseCode();
        if (code == 401 || (code >= 300 && code < 400)) throw new Expired();
        if (code != 200) throw new Exception("HTTP " + code);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        try (InputStream in = c.getInputStream()) { byte[] buf = new byte[16384]; int n; while ((n = in.read(buf)) > 0) o.write(buf, 0, n); }
        String txt = o.toString("UTF-8").trim();
        if (!txt.startsWith("{")) throw new Expired(); // halaman login / HTML
        JSONObject j = new JSONObject(txt);
        if (j.optInt("Code", 0) == 95) throw new Expired();
        return j;
    }
}
