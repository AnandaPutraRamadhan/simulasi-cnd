package id.cnd.simulasi;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/** Pemeriksaan latar belakang (±15 menit): ambil pengajuan TIF yang lebih baru dari yang terakhir diketahui. */
public class TifJobService extends JobService {

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(() -> {
            boolean retry = false;
            try { check(); } catch (Exception e) { retry = true; }
            jobFinished(params, retry);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    private void check() throws Exception {
        SharedPreferences p = TifNotif.prefs(this);
        String apiKey = p.getString("apiKey", null), project = p.getString("projectId", null), refresh = p.getString("refreshToken", null);
        if (apiKey == null || project == null || refresh == null) return;
        long lastT = p.getLong("lastT", System.currentTimeMillis());

        // 1. Tukar refresh token menjadi ID token
        String body = "grant_type=refresh_token&refresh_token=" + URLEncoder.encode(refresh, "UTF-8");
        JSONObject tok = new JSONObject(http("https://securetoken.googleapis.com/v1/token?key=" + apiKey,
                "application/x-www-form-urlencoded", body, null));
        String idToken = tok.getString("id_token");
        String newRefresh = tok.optString("refresh_token", refresh);
        if (!newRefresh.equals(refresh)) p.edit().putString("refreshToken", newRefresh).apply();

        // 2. Ambil pengajuan TIF dengan waktu > lastT
        JSONObject q = new JSONObject("{\"structuredQuery\":{\"from\":[{\"collectionId\":\"tif\"}],"
                + "\"where\":{\"fieldFilter\":{\"field\":{\"fieldPath\":\"t\"},\"op\":\"GREATER_THAN\",\"value\":{\"integerValue\":\"" + lastT + "\"}}},"
                + "\"orderBy\":[{\"field\":{\"fieldPath\":\"t\"},\"direction\":\"ASCENDING\"}],\"limit\":20}}");
        String res = http("https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents:runQuery",
                "application/json", q.toString(), idToken);
        JSONArray arr = new JSONArray(res);
        List<String> names = new ArrayList<>();
        long maxT = lastT;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject doc = arr.getJSONObject(i).optJSONObject("document");
            if (doc == null) continue;
            JSONObject f = doc.getJSONObject("fields");
            long t = Long.parseLong(f.getJSONObject("t").optString("integerValue", "0"));
            String status = f.has("status") ? f.getJSONObject("status").optString("stringValue", "") : "";
            if (t > maxT) maxT = t;
            if (!"Diproses".equals(status)) continue;
            String nama = f.has("nama") ? f.getJSONObject("nama").optString("stringValue", "-") : "-";
            String by = f.has("byNama") ? f.getJSONObject("byNama").optString("stringValue", "") : "";
            names.add(nama + (by.isEmpty() ? "" : " · dari " + by));
        }
        if (!names.isEmpty()) {
            String title = names.size() == 1 ? "Pengajuan TIF baru" : names.size() + " pengajuan TIF baru";
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < names.size(); i++) { if (i > 0) sb.append("\n"); sb.append(names.get(i)); }
            TifNotif.show(this, title, sb.toString(), (int) (maxT % 100000));
        }
        TifNotif.setLastT(this, maxT);

        // 3. Tugas yang dititipkan admin dari Chrome (config/hpTugas) untuk akun ini
        checkChrome(p, project, idToken, tok.optString("user_id", ""));
    }

    private void checkChrome(SharedPreferences p, String project, String idToken, String uid) throws Exception {
        if (uid.isEmpty()) return;
        JSONObject fields;
        try {
            fields = new JSONObject(http("https://firestore.googleapis.com/v1/projects/" + project + "/databases/(default)/documents/config/hpTugas",
                    null, null, idToken)).optJSONObject("fields");
        } catch (Exception e) {
            if (String.valueOf(e.getMessage()).startsWith("HTTP 404")) return; // belum pernah ada tugas
            throw e;
        }
        if (fields == null) return;
        long last = p.getLong("lastChrome", 0), max = last;
        int n = 0;
        for (Iterator<String> it = fields.keys(); it.hasNext(); ) {
            JSONObject m = fields.getJSONObject(it.next()).optJSONObject("mapValue");
            JSONObject f = m == null ? null : m.optJSONObject("fields");
            if (f == null || !uid.equals(str(f, "uid")) || !"tunggu".equals(str(f, "st")) || !f.has("t")) continue;
            long t = Long.parseLong(f.getJSONObject("t").optString("integerValue", "0"));
            if (t <= last) continue;
            n++;
            if (t > max) max = t;
        }
        if (n == 0) return;
        TifNotif.show(this, "Permintaan dari Chrome", n + " tugas Capital menunggu dikerjakan di HP ini. Ketuk untuk membuka.", 100002);
        p.edit().putLong("lastChrome", max).apply();
    }

    private static String str(JSONObject f, String k) {
        JSONObject v = f.optJSONObject(k);
        return v == null ? "" : v.optString("stringValue", "");
    }

    private static String http(String url, String type, String body, String bearer) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        if (bearer != null) c.setRequestProperty("Authorization", "Bearer " + bearer);
        if (body != null) { // tanpa body = GET
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", type);
            try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
        }
        int code = c.getResponseCode();
        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        if (in != null) { byte[] buf = new byte[8192]; int n; while ((n = in.read(buf)) > 0) bo.write(buf, 0, n); in.close(); }
        c.disconnect();
        String s = bo.toString("UTF-8");
        if (code >= 400) throw new Exception("HTTP " + code + ": " + s);
        return s;
    }
}
