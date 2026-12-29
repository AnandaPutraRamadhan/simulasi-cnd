package id.cnd.simulasi;

import android.annotation.SuppressLint;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.ValueCallback;
import android.widget.Toast;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;

public class MainActivity extends AppCompatActivity {

    private static final String START_URL = "https://appassets.androidplatform.net/assets/www/index.html";
    private WebView webView;
    private ValueCallback<Uri[]> fileCallback;
    private final ActivityResultLauncher<String> pickImage =
            registerForActivityResult(new ActivityResultContracts.GetContent(), uri -> {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(uri != null ? new Uri[]{uri} : null);
                    fileCallback = null;
                }
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        setContentView(webView);

        // Melayani file aplikasi dari folder assets lewat origin https lokal,
        // sehingga localStorage berfungsi dan file tidak dibuka dari file://.
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("appassets.androidplatform.net".equals(u.getHost())) return false;
                startActivity(new Intent(Intent.ACTION_VIEW, u)); // tautan luar dibuka di browser
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() { // dialog, date picker & pilih file gambar
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                try {
                    pickImage.launch("image/*");
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });
        webView.addJavascriptInterface(new Bridge(), "Android");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // Tombol back HP mengikuti tombol kembali di aplikasi (window.appBack); "exit" = tutup aplikasi.
                webView.evaluateJavascript("(window.appBack ? window.appBack() : 'none')", v -> {
                    if (v != null && v.contains("ok")) return;
                    if (v != null && v.contains("exit")) { finish(); return; }
                    if (webView.canGoBack()) webView.goBack(); else finish();
                });
            }
        });

        if (savedInstanceState != null) webView.restoreState(savedInstanceState);
        else webView.loadUrl(START_URL + routeHash(getIntent()));
    }

    // Ketuk notifikasi → buka layar Pengajuan TIF
    private static String routeHash(Intent i) {
        String r = i != null ? i.getStringExtra("route") : null;
        return r != null && r.matches("[a-z-]+(/[A-Za-z0-9_-]+)?") ? "#" + r : "";
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String h = routeHash(intent);
        if (!h.isEmpty() && webView != null) webView.evaluateJavascript("location.hash='" + h + "'", null);
    }

    /** Aktivitas yang sedang terbuka (untuk memberi tahu halaman saat hasil TIF latar belakang selesai). */
    static java.lang.ref.WeakReference<MainActivity> LIVE = new java.lang.ref.WeakReference<>(null);

    void pingCapital() {
        runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript("window.onCapital && window.onCapital()", null); });
    }

    @Override
    protected void onPause() {
        super.onPause();
        LIVE = new java.lang.ref.WeakReference<>(null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        LIVE = new java.lang.ref.WeakReference<>(this);
        if (TifCheckService.hasResults(this) && webView != null)
            webView.evaluateJavascript("window.onCapital && window.onCapital()", null);
        // Hasil dari portal Capital (CapitalActivity) → beri tahu halaman aplikasi
        if (CapitalActivity.pendingResult != null && webView != null)
            webView.evaluateJavascript("window.onCapital && window.onCapital()", null);
    }

    private void js(String code) { runOnUiThread(() -> webView.evaluateJavascript(code, null)); }

    /** Unduh APK terbaru lalu buka layar pasang Android. Progres dikirim ke window.onUpd(persen|'error:..'|'install'). */
    private void downloadApk(String url) {
        new Thread(() -> {
            try {
                File dir = new File(getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("folder");
                File f = new File(dir, "SimulasiCND.apk");
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                // GitHub mengalihkan ke host unduhan lain; ikuti manual bila perlu
                int code = c.getResponseCode(), hops = 0;
                while ((code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && hops++ < 5) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    c = (java.net.HttpURLConnection) new java.net.URL(new java.net.URL(c.getURL(), loc).toString()).openConnection();
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(60000);
                    code = c.getResponseCode();
                }
                if (code != 200) throw new Exception("HTTP " + code);
                long total = c.getContentLengthLong(), got = 0;
                int last = -1;
                try (java.io.InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        got += n;
                        int pct = total > 0 ? (int) (got * 100 / total) : -1;
                        if (pct != last && (pct < 0 ? got % (512 * 1024) < 16384 : true)) { last = pct; final int p = pct; js("window.onUpd && window.onUpd(" + p + ")"); }
                    }
                }
                js("window.onUpd && window.onUpd('install')");
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
            } catch (Exception e) {
                String m = String.valueOf(e.getMessage()).replaceAll("[^A-Za-z0-9 .:_-]", "");
                js("window.onUpd && window.onUpd('error:" + m + "')");
            }
        }).start();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    private Uri cacheFile(String name, byte[] bytes) throws Exception {
        File dir = new File(getCacheDir(), "exports");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("cache");
        File f = new File(dir, name);
        try (FileOutputStream out = new FileOutputStream(f)) { out.write(bytes); }
        return FileProvider.getUriForFile(this, getPackageName() + ".files", f);
    }

    /** Fungsi yang dipanggil dari JavaScript (window.Android). */
    private class Bridge {
        // ===== Portal Capital (admin) =====
        @JavascriptInterface
        public void capitalOpen(String taskJson) {
            CapitalActivity.pendingResult = null;
            Intent i = new Intent(MainActivity.this, CapitalActivity.class);
            i.putExtra("task", taskJson);
            runOnUiThread(() -> startActivity(i));
        }

        /** Semua hasil Capital yang menunggu: dari halaman Capital + dari pengecekan latar belakang. */
        @JavascriptInterface
        public String capitalResults() {
            org.json.JSONArray a = TifCheckService.takeResults(MainActivity.this);
            String r = CapitalActivity.pendingResult;
            CapitalActivity.pendingResult = null;
            if (r != null) { try { a.put(new JSONObject(r)); } catch (Exception ignored) { } }
            return a.toString();
        }

        @JavascriptInterface
        public int capitalQueue() { return TifCheckService.queueSize(MainActivity.this); }

        @JavascriptInterface
        public String capitalResult() {
            String r = CapitalActivity.pendingResult;
            CapitalActivity.pendingResult = null;
            return r == null ? "" : r;
        }

        // ===== Update aplikasi =====
        @JavascriptInterface
        public boolean canInstall() {
            return Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls();
        }

        @JavascriptInterface
        public void openInstallSettings() {
            if (Build.VERSION.SDK_INT >= 26)
                runOnUiThread(() -> startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))));
        }

        @JavascriptInterface
        public void downloadUpdate(String url) {
            if (url == null || !url.startsWith("https://github.com/AnandaPutraRamadhan/simulasi-cnd/")) return;
            downloadApk(url);
        }

        // ===== Notifikasi pengajuan TIF untuk admin =====
        @JavascriptInterface
        public void notifyTif(String title, String text, int id) {
            TifNotif.show(MainActivity.this, title, text, id);
        }

        @JavascriptInterface
        public void startTifWatch(String apiKey, String projectId, String refreshToken, double lastT) {
            TifNotif.start(MainActivity.this, apiKey, projectId, refreshToken, (long) lastT);
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 77);
            });
        }

        @JavascriptInterface
        public void stopTifWatch() {
            TifNotif.stop(MainActivity.this);
        }

        @JavascriptInterface
        public void tifSeen(double t) {
            TifNotif.setLastT(MainActivity.this, (long) t);
        }

        @JavascriptInterface
        public void print(final String jobName) {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
                PrintDocumentAdapter adapter = webView.createPrintDocumentAdapter(jobName);
                pm.print(jobName, adapter, new PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            });
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(MainActivity.this::finish);
        }

        @JavascriptInterface
        public void share(String text) {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            i.putExtra(Intent.EXTRA_TEXT, text);
            startActivity(Intent.createChooser(i, "Bagikan simulasi"));
        }

        @JavascriptInterface
        public void saveImage(String fileName, String base64) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String name = fileName.replaceAll("[^A-Za-z0-9._-]", "_");
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                    v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/SimulasiCND");
                    Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new Exception("MediaStore");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) { out.write(bytes); }
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Tersimpan di Galeri › Pictures/SimulasiCND", Toast.LENGTH_LONG).show());
                } else {
                    Uri uri = cacheFile(name, bytes);
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("image/jpeg");
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(i, "Simpan / kirim gambar"));
                }
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Gagal menyimpan gambar", Toast.LENGTH_SHORT).show());
            }
        }

        @JavascriptInterface
        public void shareImages(String json, String title) {
            try {
                JSONArray arr = new JSONArray(json);
                ArrayList<Uri> uris = new ArrayList<>();
                for (int k = 0; k < arr.length(); k++) {
                    JSONObject o = arr.getJSONObject(k);
                    uris.add(cacheFile(o.getString("name").replaceAll("[^A-Za-z0-9._-]", "_"), Base64.decode(o.getString("data"), Base64.DEFAULT)));
                }
                Intent i = new Intent(Intent.ACTION_SEND_MULTIPLE);
                i.setType("image/jpeg");
                i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                if (title != null && !title.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, title);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(i, "Bagikan gambar"));
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Gagal membagikan gambar", Toast.LENGTH_SHORT).show());
            }
        }

        // Bagikan file (gambar JPG / PDF hasil cetak) lewat menu bagikan Android.
        @JavascriptInterface
        public void shareFile(String fileName, String mime, String base64, String text) {
            try {
                Uri uri = cacheFile(fileName.replaceAll("[^A-Za-z0-9._-]", "_"), Base64.decode(base64, Base64.DEFAULT));
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType(mime);
                i.putExtra(Intent.EXTRA_STREAM, uri);
                if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(i, "Bagikan simulasi"));
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Gagal membagikan file", Toast.LENGTH_SHORT).show());
            }
        }

        // Simpan file ke HP: gambar ke Pictures/SimulasiCND, PDF ke Download/SimulasiCND.
        @JavascriptInterface
        public void saveFile(String fileName, String mime, String base64) {
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                String name = fileName.replaceAll("[^A-Za-z0-9._-]", "_");
                boolean isImage = mime.startsWith("image/");
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, (isImage ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS) + "/SimulasiCND");
                    Uri col = isImage ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    Uri uri = getContentResolver().insert(col, v);
                    if (uri == null) throw new Exception("MediaStore");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) { out.write(bytes); }
                    final String where = isImage ? "Galeri › Pictures/SimulasiCND" : "Download/SimulasiCND";
                    runOnUiThread(() -> Toast.makeText(MainActivity.this, "Tersimpan di " + where, Toast.LENGTH_LONG).show());
                } else {
                    Uri uri = cacheFile(name, bytes);
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType(mime);
                    i.putExtra(Intent.EXTRA_STREAM, uri);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(i, "Simpan / kirim file"));
                }
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Gagal menyimpan file", Toast.LENGTH_SHORT).show());
            }
        }

        @JavascriptInterface
        public void saveText(String fileName, String content) {
            try {
                File dir = new File(getCacheDir(), "exports");
                if (!dir.exists() && !dir.mkdirs()) return;
                File f = new File(dir, fileName.replaceAll("[^A-Za-z0-9._-]", "_"));
                try (FileOutputStream out = new FileOutputStream(f)) {
                    out.write(new byte[]{(byte) 0xEF, (byte) 0xBB, (byte) 0xBF});
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                }
                Uri uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/csv");
                i.putExtra(Intent.EXTRA_STREAM, uri);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(i, "Simpan / kirim CSV"));
            } catch (Exception ignored) {
            }
        }
    }
}
