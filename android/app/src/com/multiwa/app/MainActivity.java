package com.multiwa.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Locale;

/** Pantalla de la app: muestra MultiWA (la misma web app) servida por el servidor que corre en el teléfono. */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 1, REQ_GEO = 2, REQ_MIC = 3, REQ_NOTIF = 4, REQ_STORAGE = 5;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView web;
    private LinearLayout splash;
    private TextView splashText;
    private Button logBtn, startBtn;
    private volatile boolean waiting;
    private boolean loaded;
    private String pendingTarget;
    private long waitStarted;
    private ValueCallback<Uri[]> fileCallback;
    private GeolocationPermissions.Callback geoCallback;
    private String geoOrigin;
    private PermissionRequest micRequest;
    private String pendingDownloadUrl, pendingDownloadName;
    private String versionName = "";
    private boolean refreshOnResume;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try {
            versionName = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception ignored) {
        }
        root = new FrameLayout(this);
        root.setBackgroundColor(bg());
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        splash = buildSplash();
        root.addView(splash, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        setupWeb();
        if (!License.ok(this)) {
            showActivation();
            return;
        }
        startApp();
    }

    private void startApp() {
        if (!NodeService.running) NodeService.start(this);
        handleIntent(getIntent());
        waitForServer();
    }

    /** Pide el código de activación de este celular antes de abrir la app. */
    private void showActivation() {
        final String device = License.deviceCode(this);
        int fg = night() ? Color.WHITE : Color.BLACK;
        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(bg());
        scroll.setFillViewport(true);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(28), dp(40), dp(28), dp(28));
        scroll.addView(box);
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        box.addView(icon, new LinearLayout.LayoutParams(dp(84), dp(84)));
        TextView title = new TextView(this);
        title.setText("Activar MultiWA");
        title.setTextSize(24);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(fg);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(14), 0, dp(8));
        box.addView(title);
        TextView hint = new TextView(this);
        hint.setText("Envía este código a quien te dio la app. Te responderá con tu código de activación.");
        hint.setTextSize(15);
        hint.setTextColor(0xFF8E8E93);
        hint.setGravity(Gravity.CENTER);
        box.addView(hint);
        TextView code = new TextView(this);
        code.setText(device);
        code.setTextSize(34);
        code.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        code.setTextColor(0xFF25D366);
        code.setGravity(Gravity.CENTER);
        code.setTextIsSelectable(true);
        code.setPadding(0, dp(18), 0, dp(10));
        box.addView(code);
        Button share = new Button(this);
        share.setText("Enviar código");
        share.setOnClickListener(v -> {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, "Mi código de MultiWA: " + device);
            try {
                startActivity(Intent.createChooser(i, "Enviar código"));
            } catch (Exception ignored) {
            }
        });
        box.addView(share, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        final android.widget.EditText input = new android.widget.EditText(this);
        input.setHint("Pega aquí el código de activación");
        input.setTextSize(18);
        input.setGravity(Gravity.CENTER);
        input.setTextColor(fg);
        input.setMinLines(2);
        input.setInputType(android.text.InputType.TYPE_CLASS_TEXT | android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE | android.text.InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS | android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        LinearLayout.LayoutParams il = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        il.topMargin = dp(30);
        box.addView(input, il);
        Button ok = new Button(this);
        ok.setText("Activar");
        LinearLayout.LayoutParams ol = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ol.topMargin = dp(12);
        box.addView(ok, ol);
        ok.setOnClickListener(v -> {
            if (License.activate(this, input.getText().toString())) {
                root.removeView(scroll);
                startApp();
            } else {
                Toast.makeText(this, "Código incorrecto para este celular", Toast.LENGTH_LONG).show();
            }
        });
        root.addView(scroll, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private boolean night() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private int bg() {
        return night() ? Color.BLACK : Color.WHITE;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private LinearLayout buildSplash() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(bg());
        box.setPadding(dp(32), dp(32), dp(32), dp(32));
        box.setClickable(true);
        ImageView icon = new ImageView(this);
        icon.setImageResource(R.mipmap.ic_launcher);
        box.addView(icon, new LinearLayout.LayoutParams(dp(96), dp(96)));
        TextView title = new TextView(this);
        title.setText("MultiWA");
        title.setTextSize(24);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(night() ? Color.WHITE : Color.BLACK);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(14), 0, dp(6));
        box.addView(title);
        splashText = new TextView(this);
        splashText.setTextSize(15);
        splashText.setTextColor(0xFF8E8E93);
        splashText.setGravity(Gravity.CENTER);
        splashText.setText("Iniciando…");
        box.addView(splashText);
        ProgressBar pb = new ProgressBar(this);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(40), dp(40));
        lp.topMargin = dp(22);
        box.addView(pb, lp);
        startBtn = new Button(this);
        startBtn.setText("Iniciar servidor");
        startBtn.setVisibility(View.GONE);
        startBtn.setOnClickListener(v -> {
            startBtn.setVisibility(View.GONE);
            NodeService.start(this);
        });
        LinearLayout.LayoutParams bl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bl.topMargin = dp(18);
        box.addView(startBtn, bl);
        logBtn = new Button(this);
        logBtn.setText("Ver registro");
        logBtn.setVisibility(View.GONE);
        logBtn.setOnClickListener(v -> showLog());
        box.addView(logBtn, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return box;
    }

    @SuppressWarnings("deprecation")
    private void setupWeb() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setUserAgentString(s.getUserAgentString() + " MultiWA-Android/" + versionName);
        web.setBackgroundColor(bg());
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "MultiWAAndroid");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, cd, mime, len) -> download(url, URLUtil.guessFileName(url, cd, mime)));
    }

    // ---------- Esperar al servidor ----------

    private void waitForServer() {
        if (waiting) return;
        waiting = true;
        waitStarted = SystemClock.elapsedRealtime();
        splash.setVisibility(View.VISIBLE);
        new Thread(() -> {
            while (!isFinishing() && !NodeService.healthy()) {
                ui.post(() -> {
                    String st = NodeService.status;
                    boolean stopped = "Detenido".equals(st);
                    splashText.setText(stopped ? "El servidor está detenido" : st);
                    startBtn.setVisibility(stopped ? View.VISIBLE : View.GONE);
                    if (SystemClock.elapsedRealtime() - waitStarted > 40000) logBtn.setVisibility(View.VISIBLE);
                });
                SystemClock.sleep(400);
            }
            ui.post(() -> {
                waiting = false;
                if (isFinishing()) return;
                splashText.setText("Abriendo…");
                String target = pendingTarget != null ? pendingTarget : "/";
                pendingTarget = null;
                web.loadUrl(NodeService.BASE + target);
            });
        }).start();
    }

    private void hideSplash() {
        if (splash.getVisibility() != View.VISIBLE) return;
        splash.animate().alpha(0f).setDuration(180).withEndAction(() -> {
            splash.setVisibility(View.GONE);
            splash.setAlpha(1f);
            logBtn.setVisibility(View.GONE);
        }).start();
    }

    private void handleIntent(Intent i) {
        if (i == null) return;
        String jid = i.getStringExtra("jid");
        String url = i.getStringExtra("url");
        i.removeExtra("jid");
        i.removeExtra("url");
        String target = null;
        if (jid != null && !jid.isEmpty()) target = "/#/chat/" + Uri.encode(jid);
        else if (url != null && url.startsWith("/")) target = url;
        if (target == null) return;
        if (loaded && splash.getVisibility() != View.VISIBLE) {
            if (target.startsWith("/#")) web.evaluateJavascript("location.hash=" + JSONObject.quote(target.substring(1)), null);
            else web.loadUrl(NodeService.BASE + target);
        } else pendingTarget = target;
    }

    // ---------- WebView ----------

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return openOutside(request.getUrl());
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url != null && url.startsWith(NodeService.BASE) && !waiting) {
                loaded = true;
                hideSplash();
                askOnce();
            }
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) {
                loaded = false;
                waitForServer();
            }
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            root.removeView(web);
            web.destroy();
            web = new WebView(MainActivity.this);
            root.addView(web, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            setupWeb();
            loaded = false;
            waitForServer();
            return true;
        }
    }

    /** Enlaces externos (mapas, wa.me, correos, teléfonos) se abren fuera de la app */
    private boolean openOutside(Uri u) {
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase(Locale.ROOT);
        String host = u.getHost();
        if ((scheme.equals("http") || scheme.equals("https")) && ("127.0.0.1".equals(host) || "localhost".equals(host))) return false;
        if (scheme.equals("blob") || scheme.equals("data") || scheme.equals("about") || scheme.equals("javascript")) return false;
        try {
            Intent i;
            if (scheme.equals("intent")) {
                i = Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME);
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                i.setSelector(null);
            } else i = new Intent(Intent.ACTION_VIEW, u);
            startActivity(i);
        } catch (Exception e) {
            toast("No hay una app para abrir este enlace");
        }
        return true;
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            LinkedHashSet<String> mimes = new LinkedHashSet<>();
            String[] accept = params.getAcceptTypes();
            if (accept != null) for (String a : accept) for (String raw : a.split(",")) {
                String t = raw.trim().toLowerCase(Locale.ROOT);
                if (t.isEmpty()) continue;
                if (t.startsWith(".")) {
                    String m = MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.substring(1));
                    if (m != null) mimes.add(m);
                    if (t.equals(".csv") || t.equals(".txt")) mimes.addAll(Arrays.asList("text/csv", "text/comma-separated-values", "text/plain"));
                    if (t.equals(".xlsx") || t.equals(".xls")) mimes.addAll(Arrays.asList("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "application/octet-stream"));
                } else mimes.add(t);
            }
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
            if (mimes.size() == 1) i.setType(mimes.iterator().next());
            else {
                i.setType("*/*");
                if (!mimes.isEmpty()) i.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]));
            }
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(Intent.createChooser(i, "Elegir archivo"), REQ_FILE);
            } catch (Exception e) {
                fileCallback = null;
                return false;
            }
            return true;
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                callback.invoke(origin, true, false);
                return;
            }
            geoOrigin = origin;
            geoCallback = callback;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_GEO);
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            ui.post(() -> {
                if (!Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    request.deny();
                    return;
                }
                if (granted(Manifest.permission.RECORD_AUDIO)) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    return;
                }
                micRequest = request;
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            });
        }
    }

    private boolean granted(String perm) {
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE || fileCallback == null) return;
        Uri[] result = null;
        if (resultCode == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null && clip.getItemCount() > 0) {
                result = new Uri[clip.getItemCount()];
                for (int k = 0; k < clip.getItemCount(); k++) result[k] = clip.getItemAt(k).getUri();
            } else if (data.getData() != null) result = new Uri[]{data.getData()};
        }
        fileCallback.onReceiveValue(result);
        fileCallback = null;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        boolean ok = false;
        for (int r : results) ok |= r == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQ_GEO && geoCallback != null) {
            geoCallback.invoke(geoOrigin, ok, false);
            geoCallback = null;
        } else if (requestCode == REQ_MIC && micRequest != null) {
            if (ok) micRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else micRequest.deny();
            micRequest = null;
        } else if (requestCode == REQ_NOTIF) {
            refreshWeb();
            askOnce();
        } else if (requestCode == REQ_STORAGE && pendingDownloadUrl != null) {
            String u = pendingDownloadUrl, n = pendingDownloadName;
            pendingDownloadUrl = null;
            if (ok) download(u, n);
            else toast("Sin permiso para guardar en Descargas");
        }
    }

    private void refreshWeb() {
        web.evaluateJavascript("try{render()}catch(e){}", null);
    }

    // ---------- Permisos la primera vez: notificaciones y batería ----------

    private void askOnce() {
        SharedPreferences p = getSharedPreferences("app", 0);
        if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS) && !p.getBoolean("askedNotif", false)) {
            p.edit().putBoolean("askedNotif", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
            return;
        }
        if (!batteryFree() && !p.getBoolean("askedBattery", false)) {
            p.edit().putBoolean("askedBattery", true).apply();
            new AlertDialog.Builder(this)
                    .setTitle("Mantener conectados tus números")
                    .setMessage("Para que MultiWA siga funcionando con la pantalla apagada, permite que use la batería sin restricciones.")
                    .setPositiveButton("Permitir", (d, w) -> askBattery())
                    .setNegativeButton("Ahora no", null)
                    .show();
        }
    }

    private boolean batteryFree() {
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    private void askBattery() {
        refreshOnResume = true;
        try {
            if (!batteryFree()) {
                startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                return;
            }
        } catch (Exception ignored) {
        }
        try {
            startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        } catch (Exception e) {
            openAppSettings();
        }
    }

    private boolean notificationsAllowed() {
        android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        boolean on = nm == null || nm.areNotificationsEnabled();
        if (Build.VERSION.SDK_INT >= 33) on &= granted(Manifest.permission.POST_NOTIFICATIONS);
        return on;
    }

    private void requestNotifications() {
        refreshOnResume = true;
        SharedPreferences p = getSharedPreferences("app", 0);
        if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS) && (!p.getBoolean("askedNotif", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
            p.edit().putBoolean("askedNotif", true).apply();
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
                return;
            }
        } catch (Exception ignored) {
        }
        openAppSettings();
    }

    private void openAppSettings() {
        try {
            startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
        } catch (Exception ignored) {
        }
    }

    // ---------- Descargas (Excel de envíos, fotos) ----------

    private void download(String url, String name) {
        if (url.startsWith("blob:") || url.startsWith("data:")) {
            String js = "(async()=>{try{const b=await(await fetch(" + JSONObject.quote(url) + ")).blob();const r=new FileReader();r.onload=()=>MultiWAAndroid.saveDataUrl(" + JSONObject.quote(name == null ? "" : name) + ",r.result);r.readAsDataURL(b)}catch(e){}})()";
            web.evaluateJavascript(js, null);
            return;
        }
        if (Build.VERSION.SDK_INT < 29 && !granted(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
            pendingDownloadUrl = url;
            pendingDownloadName = name;
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
            return;
        }
        toast("Descargando…");
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(5000);
                c.setReadTimeout(120000);
                if (c.getResponseCode() != 200) throw new IOException("error " + c.getResponseCode());
                String type = c.getContentType();
                String cd = c.getHeaderField("Content-Disposition");
                String fname = name;
                if (fname == null || fname.isEmpty() || cd != null) fname = URLUtil.guessFileName(url, cd, type);
                Uri saved;
                try (InputStream in = c.getInputStream()) {
                    saved = save(fname, type, in);
                }
                final String fn = fname;
                ui.post(() -> downloaded(saved, fn, type));
            } catch (Exception e) {
                ui.post(() -> toast("No se pudo descargar: " + e.getMessage()));
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    private void saveDataUrl(String name, String dataUrl) {
        new Thread(() -> {
            try {
                int comma = dataUrl.indexOf(',');
                String head = dataUrl.substring(5, comma);
                String mime = head.split(";")[0];
                byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
                String fname = name == null || name.isEmpty() ? "archivo" : name;
                if (!fname.contains(".")) {
                    String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
                    if (ext != null) fname += "." + ext;
                }
                Uri saved = save(fname, mime, new ByteArrayInputStream(bytes));
                final String fn = fname;
                ui.post(() -> downloaded(saved, fn, mime));
            } catch (Exception e) {
                ui.post(() -> toast("No se pudo guardar"));
            }
        }).start();
    }

    private Uri save(String name, String mime, InputStream in) throws IOException {
        String type = mime == null ? null : mime.split(";")[0].trim();
        if (Build.VERSION.SDK_INT >= 29) {
            ContentResolver cr = getContentResolver();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            if (type != null && !type.isEmpty()) v.put(MediaStore.MediaColumns.MIME_TYPE, type);
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new IOException("sin espacio");
            try (OutputStream os = cr.openOutputStream(uri)) {
                copy(in, os);
            }
            v.clear();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            cr.update(uri, v, null, null);
            return uri;
        }
        @SuppressWarnings("deprecation")
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        dir.mkdirs();
        File f = new File(dir, name);
        for (int k = 1; f.exists(); k++) {
            int dot = name.lastIndexOf('.');
            f = new File(dir, dot > 0 ? name.substring(0, dot) + " (" + k + ")" + name.substring(dot) : name + " (" + k + ")");
        }
        try (OutputStream os = new FileOutputStream(f)) {
            copy(in, os);
        }
        return null;
    }

    private static void copy(InputStream in, OutputStream os) throws IOException {
        byte[] b = new byte[65536];
        int n;
        while ((n = in.read(b)) > 0) os.write(b, 0, n);
    }

    private void downloaded(Uri uri, String name, String mime) {
        if (uri == null) {
            toast("Guardado en Descargas: " + name);
            return;
        }
        String type = mime == null ? "*/*" : mime.split(";")[0].trim();
        new AlertDialog.Builder(this)
                .setMessage("Guardado en Descargas:\n" + name)
                .setPositiveButton("Abrir", (d, w) -> {
                    try {
                        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, type).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        startActivity(Intent.createChooser(i, "Abrir con"));
                    } catch (Exception e) {
                        toast("No hay una app para abrir este archivo");
                    }
                })
                .setNegativeButton("Listo", null)
                .show();
    }

    // ---------- Registro del servidor (para diagnosticar) ----------

    private void showLog() {
        String log = NodeService.recentLog(this);
        TextView tv = new TextView(this);
        tv.setText(log);
        tv.setTextSize(11);
        tv.setTypeface(Typeface.MONOSPACE);
        tv.setTextIsSelectable(true);
        tv.setPadding(dp(16), dp(12), dp(16), dp(12));
        ScrollView sv = new ScrollView(this);
        sv.addView(tv);
        sv.post(() -> sv.fullScroll(View.FOCUS_DOWN));
        new AlertDialog.Builder(this)
                .setTitle("Registro del servidor")
                .setView(sv)
                .setPositiveButton("Compartir", (d, w) -> {
                    Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, log);
                    startActivity(Intent.createChooser(i, "Compartir registro"));
                })
                .setNegativeButton("Cerrar", null)
                .show();
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show();
    }

    // ---------- Puente con la web app ----------

    private class Bridge {
        @JavascriptInterface
        public String version() {
            return versionName;
        }

        @JavascriptInterface
        public boolean notificationsAllowed() {
            return MainActivity.this.notificationsAllowed();
        }

        @JavascriptInterface
        public void requestNotifications() {
            ui.post(MainActivity.this::requestNotifications);
        }

        @JavascriptInterface
        public boolean batteryUnrestricted() {
            return batteryFree();
        }

        @JavascriptInterface
        public void openBattery() {
            ui.post(MainActivity.this::askBattery);
        }

        @JavascriptInterface
        public void download(String url, String name) {
            ui.post(() -> MainActivity.this.download(url, name));
        }

        @JavascriptInterface
        public void saveDataUrl(String name, String dataUrl) {
            MainActivity.this.saveDataUrl(name, dataUrl);
        }

        @JavascriptInterface
        public void showLog() {
            ui.post(MainActivity.this::showLog);
        }

        @JavascriptInterface
        public boolean lanEnabled() {
            return getSharedPreferences("app", 0).getBoolean("lan", false);
        }

        @JavascriptInterface
        public String lanUrl() {
            return NodeService.lanUrl();
        }

        @JavascriptInterface
        public void setLan(boolean on) {
            getSharedPreferences("app", 0).edit().putBoolean("lan", on).apply();
            ui.post(() -> NodeService.restart(MainActivity.this));
        }

        @JavascriptInterface
        public boolean netSupported() {
            return NodeService.netSupported(MainActivity.this);
        }

        @JavascriptInterface
        public boolean netEnabled() {
            return getSharedPreferences("app", 0).getBoolean("net", false);
        }

        @JavascriptInterface
        public String netUrl() {
            return NodeService.netUrl();
        }

        @JavascriptInterface
        public String netError() {
            return NodeService.netError();
        }

        @JavascriptInterface
        public void setNet(boolean on) {
            ui.post(() -> NodeService.setNet(MainActivity.this, on));
        }
    }

    // ---------- Ciclo de vida ----------

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    @Override
    protected void onResume() {
        super.onResume();
        NodeService.uiVisible = true;
        NodeService.clearMessages(this);
        if (!NodeService.running && !"Detenido".equals(NodeService.status)) NodeService.start(this);
        web.onResume();
        if (refreshOnResume) {
            refreshOnResume = false;
            refreshWeb();
        }
    }

    @Override
    protected void onPause() {
        NodeService.uiVisible = false;
        web.onPause();
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (splash.getVisibility() != View.VISIBLE && web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        NodeService.uiVisible = false;
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
