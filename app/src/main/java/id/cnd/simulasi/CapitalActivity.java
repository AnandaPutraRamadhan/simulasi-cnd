package id.cnd.simulasi;

import android.annotation.SuppressLint;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.os.Bundle;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Membuka portal calc.capbnk.net di dalam aplikasi (khusus admin).
 * Admin login sendiri; skrip assets/capital.js mengisi form Pengajuan TIF (SAVE tetap ditekan admin),
 * menunggu hasil di Report TIF, dan membaca Data Approval. Hasil dikirim kembali ke halaman aplikasi.
 * Password tidak pernah disimpan; hanya cookie sesi WebView (seperti browser biasa).
 */
public class CapitalActivity extends AppCompatActivity {

    static final String HOME = "https://calc.capbnk.net/Dashboard/Home";
    /** Hasil terakhir untuk diambil MainActivity (window.Android.capitalResult). */
    static volatile String pendingResult = null;

    private WebView web;
    private TextView status;
    private JSONObject task;
    private String script;
    private volatile boolean finished = false;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        try { task = new JSONObject(getIntent().getStringExtra("task")); } catch (Exception e) { task = new JSONObject(); }
        try (InputStream in = getAssets().open("capital.js")) {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
            while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
            script = o.toString("UTF-8");
        } catch (Exception e) { script = ""; }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(Color.parseColor("#031B3F"));
        int p = dp(10);
        bar.setPadding(dp(14), p, p, p);
        LinearLayout txt = new LinearLayout(this);
        txt.setOrientation(LinearLayout.VERTICAL);
        TextView title = new TextView(this);
        title.setText(task.optString("title", "tif".equals(task.optString("mode")) ? "Capital · Pengajuan TIF" : "Capital · Data Approval"));
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        title.setTypeface(null, android.graphics.Typeface.BOLD);
        status = new TextView(this);
        status.setTextColor(Color.parseColor("#FFD54F"));
        status.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        status.setText("Membuka calc.capbnk.net…");
        txt.addView(title);
        txt.addView(status);
        bar.addView(txt, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button close = new Button(this);
        close.setText("Tutup");
        close.setAllCaps(false);
        close.setOnClickListener(v -> cancel());
        bar.addView(close);
        root.addView(bar);
        // garis merah di bawah header (warna aplikasi)
        android.view.View red = new android.view.View(this);
        red.setBackgroundColor(Color.parseColor("#E2101A"));
        root.addView(red, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        web = new WebView(this);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && url.startsWith("https://calc.capbnk.net")) inject();
            }
        });
        web.addJavascriptInterface(new Cap(), "CapBridge");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() { cancel(); }
        });
        web.loadUrl(HOME);
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private void inject() {
        if (finished || script.isEmpty()) return;
        web.evaluateJavascript("window.__CAPTASK=" + task.toString() + ";" + script, null);
    }

    private void cancel() {
        if (finished) { finish(); return; }
        try {
            JSONObject r = new JSONObject();
            r.put("mode", task.optString("mode"));
            r.put("tifId", task.optString("tifId"));
            r.put("ok", false);
            r.put("cancel", true);
            r.put("phase", task.optString("phase", "submit"));
            pendingResult = r.toString();
        } catch (Exception ignored) { }
        finished = true;
        finish();
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    /** Unduh gambar (signed URL ±15 menit), kecilkan ke JPEG < 650 KB, kembalikan data URL. */
    static String fetchJpeg(String u) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(true);
        int code = c.getResponseCode();
        if (code != 200) throw new Exception("HTTP " + code);
        Bitmap bm;
        try (InputStream in = c.getInputStream()) { bm = BitmapFactory.decodeStream(in); }
        if (bm == null) throw new Exception("bukan gambar");
        int max = 1600;
        for (int tries = 0; tries < 6; tries++) {
            float sc = Math.min(1f, (float) max / Math.max(bm.getWidth(), bm.getHeight()));
            Bitmap s = sc < 1f ? Bitmap.createScaledBitmap(bm, Math.round(bm.getWidth() * sc), Math.round(bm.getHeight() * sc), true) : bm;
            // latar putih untuk PNG transparan
            Bitmap w = Bitmap.createBitmap(s.getWidth(), s.getHeight(), Bitmap.Config.ARGB_8888);
            android.graphics.Canvas cv = new android.graphics.Canvas(w);
            cv.drawColor(Color.WHITE);
            cv.drawBitmap(s, 0, 0, null);
            for (int q : new int[]{85, 75, 65}) {
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                w.compress(Bitmap.CompressFormat.JPEG, q, o);
                if (o.size() < 650000) return "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
            }
            max = Math.round(max * 0.8f);
        }
        throw new Exception("gambar terlalu besar");
    }

    /** Dipanggil dari capital.js (window.CapBridge). */
    private class Cap {
        @JavascriptInterface
        public String task() { return task.toString(); }

        @JavascriptInterface
        public void status(String msg) { runOnUiThread(() -> status.setText(msg)); }

        @JavascriptInterface
        public void phase(String p) {
            try { task.put("phase", p); } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void put(String k, String v) {
            try { if ("nip".equals(k)) task.put(k, v); } catch (Exception ignored) { }
        }

        /** SAVE berhasil: pengecekan hasil dipindah ke layanan latar belakang, halaman ditutup. */
        @JavascriptInterface
        public void handoff(String json) {
            if (finished) return;
            finished = true;
            String nip = task.optString("nip"), mitra = "";
            try { JSONObject o = new JSONObject(json); nip = o.optString("nip", nip); mitra = o.optString("mitra", ""); } catch (Exception ignored) { }
            TifCheckService.enqueue(CapitalActivity.this, task.optString("tifId"), task.optString("nama"), nip, mitra);
            try {
                JSONObject r = new JSONObject();
                r.put("mode", "tif"); r.put("tifId", task.optString("tifId")); r.put("ok", false);
                r.put("queued", true); r.put("phase", "check"); r.put("nip", nip);
                pendingResult = r.toString();
            } catch (Exception ignored) { }
            runOnUiThread(CapitalActivity.this::finish);
        }

        @JavascriptInterface
        public void done(String json) {
            if (finished) return;
            finished = true;
            new Thread(() -> {
                String out = json;
                try {
                    JSONObject r = new JSONObject(json);
                    r.put("mode", task.optString("mode"));
                    r.put("tifId", task.optString("tifId"));
                    // Data TIF langsung dikembalikan; gambarnya diambil layanan latar belakang
                    if (r.optBoolean("ok") && r.optBoolean("noImg") && !r.optString("reffId").isEmpty()) {
                        try {
                            TifCheckService.enqueueGambar(CapitalActivity.this, task.optString("tifId"), task.optString("nama"), r.optString("nip"), r.optString("reffId"));
                            r.put("nanti", true);
                        } catch (Exception ignored) { }
                    }
                    if (r.optBoolean("ok") && r.has("flagUrl")) {
                        runOnUiThread(() -> status.setText("Mengunduh gambar Flagging & Estimasi…"));
                        try {
                            r.put("flagImg", fetchJpeg(r.getString("flagUrl")));
                            r.put("estImg", fetchJpeg(r.getString("estUrl")));
                        } catch (Exception e) {
                            r.put("imgErr", String.valueOf(e.getMessage()));
                        }
                        r.remove("flagUrl");
                        r.remove("estUrl"); // link bertanda tangan tidak disimpan
                    }
                    out = r.toString();
                } catch (Exception ignored) { }
                pendingResult = out;
                runOnUiThread(CapitalActivity.this::finish);
            }).start();
        }
    }
}
