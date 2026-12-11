package com.multiwa.app;

import android.app.ActivityManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.ServiceInfo;
import android.net.ConnectivityManager;
import android.net.LinkProperties;
import android.net.Network;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Mantiene vivo el servidor (Node.js) aunque se cierre la app, y muestra los avisos como notificaciones. */
public class NodeService extends Service {
    public static final int PORT = 47800;
    public static final String BASE = "http://127.0.0.1:" + PORT;
    static final String CH_SERVICE = "servicio";
    static final String CH_MSG = "mensajes";
    static final int ID_SERVICE = 1;
    static final int ID_MSG = 2;

    public static volatile String status = "Iniciando…";
    public static volatile boolean uiVisible;
    public static volatile boolean running;
    static final Set<String> shownTags = Collections.synchronizedSet(new HashSet<String>());
    private static final ArrayDeque<String> lastLines = new ArrayDeque<>();

    private volatile boolean stopping;
    private volatile Process proc;
    private volatile Process tunnelProc;
    public static volatile String tunnelUrl = "";
    public static volatile String tunnelError = "";
    public static volatile int tunnelFails;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private String nativeKey;
    private NotificationManager nm;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        createChannels();
        try {
            startForegroundCompat(serviceNotification("Iniciando…"));
        } catch (Exception e) {
            // Android no dejó arrancar en segundo plano (por ejemplo al encender en algunas marcas): se intenta al abrir la app
            running = false;
            stopSelf();
            return;
        }
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "multiwa:servidor");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
            if (wm != null) {
                wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "multiwa:wifi");
                wifiLock.setReferenceCounted(false);
                wifiLock.acquire();
            }
        } catch (Exception ignored) {
        }
        byte[] b = new byte[24];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02x", x));
        nativeKey = sb.toString();
        new Thread(this::supervise, "servidor").start();
        new Thread(this::listenEvents, "avisos").start();
        new Thread(this::superviseTunnel, "tunel").start();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "stop".equals(intent.getAction())) {
            getSharedPreferences("app", 0).edit().putBoolean("enabled", false).apply();
            stopping = true;
            status = "Detenido";
            new Thread(this::killNode).start();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null && "restart".equals(intent.getAction())) {
            // Reinicia el servidor para que tome el nuevo modo de red (local o PC)
            status = "Reiniciando…";
            new Thread(this::killNode).start();
            return START_STICKY;
        }
        if (intent != null && "net".equals(intent.getAction())) {
            // El usuario cambió el modo "Desde internet"; si lo apagó, cierra el túnel ya mismo
            if (!getSharedPreferences("app", 0).getBoolean("net", false)) new Thread(this::killTunnel).start();
            return START_STICKY;
        }
        getSharedPreferences("app", 0).edit().putBoolean("enabled", true).apply();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        stopping = true;
        running = false;
        killNode();
        killTunnel();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        super.onDestroy();
    }

    // ---------- Notificaciones ----------

    private void createChannels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel svc = new NotificationChannel(CH_SERVICE, "Servidor activo", NotificationManager.IMPORTANCE_LOW);
        svc.setDescription("Aviso fijo mientras tus números están conectados");
        svc.setShowBadge(false);
        nm.createNotificationChannel(svc);
        NotificationChannel msg = new NotificationChannel(CH_MSG, "Mensajes y avisos", NotificationManager.IMPORTANCE_HIGH);
        msg.setDescription("Mensajes nuevos, recordatorios y alertas de tus números");
        nm.createNotificationChannel(msg);
    }

    @SuppressWarnings("deprecation")
    private Notification.Builder builder(String channel) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, channel) : new Notification.Builder(this);
    }

    private Notification serviceNotification(String text) {
        Intent open = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent stop = new Intent(this, NodeService.class).setAction("stop");
        PendingIntent ps = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = builder(CH_SERVICE)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle("MultiWA")
                .setContentText(text)
                .setOngoing(true)
                .setShowWhen(false)
                .setColor(0xFF25D366)
                .setContentIntent(pi)
                .addAction(new Notification.Action.Builder(null, "Detener", ps).build());
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    private void startForegroundCompat(Notification n) {
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID_SERVICE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(ID_SERVICE, n);
    }

    private String shownText = "";

    private void updateServiceText(String text) {
        if (stopping || text.equals(shownText)) return;
        shownText = text;
        try {
            nm.notify(ID_SERVICE, serviceNotification(text));
        } catch (Exception ignored) {
        }
    }

    @SuppressWarnings("deprecation")
    private void notifyMessage(JSONObject m) {
        if (uiVisible) return;
        String title = m.optString("title", "MultiWA");
        String body = m.optString("body", "");
        String jid = m.optString("jid", "");
        String url = m.optString("url", "");
        String tag = !jid.isEmpty() ? jid : !url.isEmpty() ? url : "multiwa";
        Intent open = new Intent(this, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra("jid", jid)
                .putExtra("url", url);
        PendingIntent pi = PendingIntent.getActivity(this, tag.hashCode(), open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = builder(CH_MSG)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setColor(0xFF25D366)
                .setCategory(Notification.CATEGORY_MESSAGE)
                .setContentIntent(pi);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        try {
            nm.notify(tag, ID_MSG, b.build());
            shownTags.add(tag);
        } catch (Exception ignored) {
        }
    }

    static void clearMessages(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        synchronized (shownTags) {
            for (String t : shownTags) nm.cancel(t, ID_MSG);
            shownTags.clear();
        }
    }

    // ---------- Servidor ----------

    private void supervise() {
        long backoff = 2000;
        while (!stopping) {
            long started = SystemClock.elapsedRealtime();
            try {
                File app = prepareFiles();
                runNode(app);
            } catch (Throwable e) {
                log("Error: " + e);
                status = "Error: " + e.getMessage();
            }
            if (stopping) break;
            if (SystemClock.elapsedRealtime() - started > 90000) backoff = 2000;
            status = "Reiniciando el servidor…";
            updateServiceText("Reiniciando…");
            SystemClock.sleep(backoff);
            backoff = Math.min(backoff * 2, 30000);
        }
    }

    private String versionTag() throws Exception {
        PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
        return pi.versionName + "-" + pi.lastUpdateTime;
    }

    private static final Object INSTALL_LOCK = new Object();

    /** Copia el servidor (assets/app.zip) a la memoria de la app la primera vez y en cada actualización */
    private File prepareFiles() throws Exception {
        synchronized (INSTALL_LOCK) {
            return installServer();
        }
    }

    private File installServer() throws Exception {
        File dir = getFilesDir();
        File app = new File(dir, "app");
        File marker = new File(app, ".instalado");
        String want = versionTag();
        if (marker.exists() && want.equals(readText(marker).trim())) return app;
        status = "Preparando la app (solo la primera vez, tarda unos segundos)…";
        // Restos de instalaciones que no terminaron
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) {
            if (f.getName().startsWith("app.tmp") || f.getName().startsWith("app.old")) deleteTree(f);
        }
        File tmp = new File(dir, "app.tmp");
        if (tmp.exists()) tmp = new File(dir, "app.tmp" + System.currentTimeMillis());
        if (!tmp.mkdirs()) throw new IOException("No se pudo crear " + tmp);
        String root = tmp.getCanonicalPath() + File.separator;
        byte[] buf = new byte[65536];
        InputStream src;
        if (License.enabled()) {
            byte[] k = License.key(this);
            if (k == null) throw new IOException("Falta la activación");
            byte[] enc = readAsset("app.enc");
            src = new ByteArrayInputStream(Crypto.gcmDecrypt(k, enc));
        } else {
            src = getAssets().open("app.zip");
        }
        try (ZipInputStream zin = new ZipInputStream(src)) {
            ZipEntry e;
            while ((e = zin.getNextEntry()) != null) {
                File out = new File(tmp, e.getName());
                if (!out.getCanonicalPath().startsWith(root)) continue;
                if (e.isDirectory()) {
                    out.mkdirs();
                    continue;
                }
                File parent = out.getParentFile();
                if (parent != null) parent.mkdirs();
                try (OutputStream os = new FileOutputStream(out)) {
                    int n;
                    while ((n = zin.read(buf)) > 0) os.write(buf, 0, n);
                }
            }
        }
        deleteTree(app);
        // Si algo de la versión anterior no se dejó borrar, se aparta para que no estorbe
        if (app.exists() && !app.renameTo(new File(dir, "app.old" + System.currentTimeMillis()))) {
            throw new IOException("No se pudo quitar la versión anterior del servidor");
        }
        if (!tmp.renameTo(app)) throw new IOException("No se pudo instalar el servidor");
        writeText(marker, want);
        return app;
    }

    private long heapMb() {
        long mb = 384;
        try {
            ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            long gb = mi.totalMem / (1024L * 1024L * 1024L);
            if (gb >= 6) mb = 1024;
            else if (gb >= 4) mb = 768;
            else if (gb >= 3) mb = 512;
        } catch (Exception ignored) {
        }
        // En teléfonos de 32 bits el proceso no puede reservar tanta memoria seguida
        return android.os.Process.is64Bit() ? mb : Math.min(mb, 512);
    }

    private String dnsServers() {
        StringBuilder sb = new StringBuilder();
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
            Network n = cm.getActiveNetwork();
            LinkProperties lp = n == null ? null : cm.getLinkProperties(n);
            if (lp != null) for (InetAddress a : lp.getDnsServers()) {
                if (sb.length() > 0) sb.append(',');
                sb.append(a.getHostAddress());
            }
        } catch (Exception ignored) {
        }
        return sb.toString();
    }

    private void runNode(File app) throws Exception {
        File lib = new File(getApplicationInfo().nativeLibraryDir);
        File data = new File(getFilesDir(), "data");
        data.mkdirs();
        File pidFile = new File(data, "node.pid");
        killStale(pidFile);
        List<String> cmd = new ArrayList<>();
        cmd.add(new File(lib, "libnode.so").getAbsolutePath());
        cmd.add("--require");
        cmd.add(new File(app, "android-preload.cjs").getAbsolutePath());
        cmd.add("--disable-warning=ExperimentalWarning");
        cmd.add("--max-old-space-size=" + heapMb());
        if (!android.os.Process.is64Bit()) cmd.add("--max-semi-space-size=4");
        cmd.add("server/src/index.js");
        ProcessBuilder pb = new ProcessBuilder(cmd).directory(app).redirectErrorStream(true);
        Map<String, String> env = pb.environment();
        env.put("LD_LIBRARY_PATH", lib.getAbsolutePath());
        env.put("HOME", getFilesDir().getAbsolutePath());
        env.put("TMPDIR", getCacheDir().getAbsolutePath());
        env.put("DATA_DIR", data.getAbsolutePath());
        env.put("PORT", String.valueOf(PORT));
        // Normalmente solo escucha dentro del teléfono (127.0.0.1). Si el usuario activa "Conectar a una PC",
        // escucha en toda la red (0.0.0.0) para poder abrirlo desde la computadora en el mismo WiFi.
        boolean lan = getSharedPreferences("app", 0).getBoolean("lan", false);
        env.put("HOST", lan ? "0.0.0.0" : "127.0.0.1");
        env.put("NODE_ENV", "production");
        env.put("SSL_CERT_FILE", new File(app, "cacert.pem").getAbsolutePath());
        env.put("OPENSSL_CONF", new File(app, "openssl.cnf").getAbsolutePath());
        env.put("NATIVE_KEY", nativeKey);
        env.put("ANDROID_DNS", dnsServers());
        env.put("TZ", TimeZone.getDefault().getID());
        env.put("LOW_DISK_MB", "1000");
        env.put("PID_FILE", pidFile.getAbsolutePath());
        env.put("MULTIWA_ANDROID", "1");
        status = "Iniciando el servidor…";
        log("---- inicio " + new java.util.Date());
        Process p = pb.start();
        proc = p;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) log(line);
        } catch (IOException ignored) {
        }
        int code = p.waitFor();
        proc = null;
        log("---- el servidor terminó (código " + code + ")");
    }

    private static int pidOf(Process p) {
        try {
            java.lang.reflect.Field f = p.getClass().getDeclaredField("pid");
            f.setAccessible(true);
            return f.getInt(p);
        } catch (Exception e) {
            return -1;
        }
    }

    private static boolean alive(int pid) {
        return pid > 0 && new File("/proc/" + pid).exists();
    }

    /** Si quedó un servidor viejo corriendo (por ejemplo tras un cierre forzado), se cierra */
    private void killStale(File pidFile) {
        try {
            if (!pidFile.exists()) return;
            int pid = Integer.parseInt(readText(pidFile).trim());
            String cmdline = readText(new File("/proc/" + pid + "/cmdline"));
            if (cmdline.contains("libnode.so")) {
                android.os.Process.sendSignal(pid, 15);
                for (int i = 0; i < 30 && alive(pid); i++) SystemClock.sleep(100);
                if (alive(pid)) android.os.Process.killProcess(pid);
                SystemClock.sleep(300);
            }
        } catch (Exception ignored) {
        }
    }

    private void killNode() {
        Process p = proc;
        if (p == null) return;
        int pid = pidOf(p);
        if (pid <= 0) {
            try {
                pid = Integer.parseInt(readText(new File(new File(getFilesDir(), "data"), "node.pid")).trim());
            } catch (Exception ignored) {
            }
        }
        if (pid > 0) android.os.Process.sendSignal(pid, 15);
        else p.destroy();
        for (int i = 0; i < 50 && alive(pid); i++) SystemClock.sleep(100);
        if (alive(pid)) android.os.Process.killProcess(pid);
        p.destroy();
    }

    // ---------- Túnel a internet (Cloudflare, sin instalar nada en la PC) ----------

    /** ¿Este teléfono puede abrir el túnel? Necesita 64 bits y el binario incluido. */
    boolean tunnelSupported() {
        if (!android.os.Process.is64Bit()) return false;
        return new File(new File(getApplicationInfo().nativeLibraryDir), "libcloudflared.so").exists();
    }

    // Cloudflare usa QUIC (UDP 7844) por defecto en túneles rápidos; muchas redes móviles lo bloquean.
    // Probamos http2 (TCP) primero —el que funciona en esas redes— y, si no logra enlace, alternamos a quic.
    private static final String[] TUNNEL_PROTOS = {"http2", "quic"};
    private volatile boolean tunnelGotUrl;

    /** Mantiene el túnel vivo mientras el usuario tenga activado "Desde internet". */
    private void superviseTunnel() {
        long backoff = 2000;
        int attempt = 0;
        while (!stopping) {
            boolean net = getSharedPreferences("app", 0).getBoolean("net", false);
            if (net && tunnelSupported() && tunnelProc == null) {
                String proto = TUNNEL_PROTOS[attempt % TUNNEL_PROTOS.length];
                long started = SystemClock.elapsedRealtime();
                tunnelGotUrl = false;
                try {
                    runTunnel(proto);
                } catch (Throwable e) {
                    log("túnel: error " + e);
                }
                if (stopping) break;
                // Si esta vuelta logró enlace y aguantó un rato, iba bien: reinicia (vuelve a http2) sin castigo.
                if (tunnelGotUrl && SystemClock.elapsedRealtime() - started > 60000) {
                    attempt = 0;
                    backoff = 2000;
                    tunnelFails = 0;
                } else {
                    attempt++;                 // no logró enlace (o se cayó pronto): prueba la otra vía
                    if (!tunnelGotUrl) tunnelFails++;
                    backoff = Math.min(backoff + 1000, 8000);
                }
                SystemClock.sleep(backoff);
            } else {
                SystemClock.sleep(1500);
                attempt = 0;
                backoff = 2000;
                tunnelFails = 0;
            }
        }
        killTunnel();
    }

    private void runTunnel(String proto) throws Exception {
        File lib = new File(getApplicationInfo().nativeLibraryDir);
        File bin = new File(lib, "libcloudflared.so");
        if (!bin.exists()) return;
        List<String> cmd = new ArrayList<>();
        cmd.add(bin.getAbsolutePath());
        cmd.add("tunnel");
        cmd.add("--no-autoupdate");
        cmd.add("--protocol");
        cmd.add(proto);
        // auto: sirve en redes IPv4, IPv6 o mixtas (algunas operadoras móviles son solo IPv6).
        cmd.add("--edge-ip-version");
        cmd.add("auto");
        cmd.add("--url");
        cmd.add("http://127.0.0.1:" + PORT);
        ProcessBuilder pb = new ProcessBuilder(cmd).directory(getFilesDir()).redirectErrorStream(true);
        Map<String, String> env = pb.environment();
        env.put("HOME", getFilesDir().getAbsolutePath());
        env.put("TMPDIR", getCacheDir().getAbsolutePath());
        env.put("TUNNEL_METRICS", "127.0.0.1:0");
        // Android no tiene /etc/resolv.conf ni los certificados donde los busca cloudflared:
        // se le pasan los DNS de la red y los certificados (los del servidor y los del sistema).
        env.put("MULTIWA_DNS", dnsServers());
        env.put("SSL_CERT_FILE", new File(new File(getFilesDir(), "app"), "cacert.pem").getAbsolutePath());
        env.put("SSL_CERT_DIR", "/apex/com.android.conscrypt/cacerts:/system/etc/security/cacerts");
        log("túnel: iniciando (" + proto + ")");
        tunnelUrl = "";
        tunnelError = "";
        Process p = pb.start();
        tunnelProc = p;
        // Vigilante: si en 30 s no hay enlace con esta vía, corta para probar la otra.
        final Process fp = p;
        Thread watch = new Thread(() -> {
            for (int i = 0; i < 300 && tunnelUrl.isEmpty() && !stopping && tunnelProc == fp; i++) SystemClock.sleep(100);
            if (tunnelUrl.isEmpty() && !stopping && tunnelProc == fp) {
                log("túnel: sin enlace con " + proto + ", probando otra vía");
                int pid = pidOf(fp);
                if (pid > 0) android.os.Process.sendSignal(pid, 15);
                else fp.destroy();
            }
        }, "tunel-watch");
        watch.setDaemon(true);
        watch.start();
        String lastLine = "";
        java.util.regex.Pattern pat = java.util.regex.Pattern.compile("https://[a-z0-9-]+\\.trycloudflare\\.com");
        try (BufferedReader r = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = r.readLine()) != null) {
                if (!line.trim().isEmpty()) lastLine = line;
                if (tunnelUrl.isEmpty()) {
                    java.util.regex.Matcher m = pat.matcher(line);
                    if (m.find()) {
                        tunnelUrl = m.group();
                        tunnelError = "";
                        tunnelGotUrl = true;
                        log("túnel listo: " + tunnelUrl);
                    }
                }
            }
        } catch (IOException ignored) {
        }
        p.waitFor();
        tunnelProc = null;
        // Si terminó sin dar enlace, guardamos una pista del porqué para mostrarla en la app
        if (tunnelUrl.isEmpty()) tunnelError = lastLine.isEmpty() ? "No se pudo crear el enlace. Revisa tu internet e inténtalo de nuevo." : lastLine;
        tunnelUrl = "";
        log("túnel: terminó (" + proto + ")" + (tunnelError.isEmpty() ? "" : " · " + tunnelError));
    }

    private void killTunnel() {
        tunnelUrl = "";
        tunnelError = "";
        tunnelFails = 0;
        Process p = tunnelProc;
        if (p == null) return;
        int pid = pidOf(p);
        if (pid > 0) android.os.Process.sendSignal(pid, 15);
        else p.destroy();
        for (int i = 0; i < 30 && alive(pid); i++) SystemClock.sleep(100);
        if (alive(pid)) android.os.Process.killProcess(pid);
        p.destroy();
        tunnelProc = null;
    }

    // ---------- Avisos del servidor (mensajes nuevos, etc.) ----------

    static boolean healthy() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(BASE + "/health").openConnection();
            c.setConnectTimeout(1500);
            c.setReadTimeout(3000);
            return c.getResponseCode() == 200;
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private void listenEvents() {
        while (!stopping) {
            if (!healthy()) {
                if (proc != null && !status.startsWith("Preparando")) status = "Iniciando el servidor…";
                SystemClock.sleep(1000);
                continue;
            }
            status = "Listo";
            updateServiceText("Tus números siguen conectados aunque cierres la app");
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(BASE + "/native/events?key=" + nativeKey).openConnection();
                c.setConnectTimeout(3000);
                c.setReadTimeout(90000);
                BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
                String line;
                while (!stopping && (line = r.readLine()) != null) {
                    if (!line.startsWith("data: ")) continue;
                    try {
                        notifyMessage(new JSONObject(line.substring(6)));
                    } catch (Exception ignored) {
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (c != null) c.disconnect();
            }
            SystemClock.sleep(2000);
        }
    }

    // ---------- Registro (para diagnosticar desde la app) ----------

    private void log(String line) {
        synchronized (lastLines) {
            lastLines.addLast(line);
            while (lastLines.size() > 300) lastLines.removeFirst();
        }
        try {
            File dir = new File(getFilesDir(), "logs");
            dir.mkdirs();
            File f = new File(dir, "servidor.log");
            if (f.length() > 1_500_000) {
                File old = new File(dir, "servidor.1.log");
                old.delete();
                f.renameTo(old);
            }
            try (FileOutputStream os = new FileOutputStream(f, true)) {
                os.write((line + "\n").getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
        }
    }

    static String recentLog(Context c) {
        StringBuilder sb = new StringBuilder();
        synchronized (lastLines) {
            for (String l : lastLines) sb.append(l).append('\n');
        }
        if (sb.length() > 0) return sb.toString();
        try {
            File f = new File(new File(c.getFilesDir(), "logs"), "servidor.log");
            try (RandomAccessFile raf = new RandomAccessFile(f, "r")) {
                long start = Math.max(0, raf.length() - 20000);
                raf.seek(start);
                byte[] b = new byte[(int) (raf.length() - start)];
                raf.readFully(b);
                return new String(b, StandardCharsets.UTF_8);
            }
        } catch (Exception e) {
            return "(sin registro)";
        }
    }

    // ---------- Utilidades ----------

    private byte[] readAsset(String name) throws IOException {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            return out.toByteArray();
        }
    }

    static String readText(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            return new String(bo.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    static void writeText(File f, String s) throws IOException {
        try (OutputStream os = new FileOutputStream(f)) {
            os.write(s.getBytes(StandardCharsets.UTF_8));
        }
    }

    static void deleteTree(File f) {
        if (!f.exists() && !isSymlink(f)) return;
        File[] kids = f.isDirectory() && !isSymlink(f) ? f.listFiles() : null;
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    // Revisa el archivo mismo (lstat). Comparar rutas canónicas fallaba siempre: /data/user/0 es un
    // enlace a /data/data, así que todo parecía enlace, no se borraban las carpetas y la app no se actualizaba.
    private static boolean isSymlink(File f) {
        try {
            return android.system.OsConstants.S_ISLNK(android.system.Os.lstat(f.getPath()).st_mode);
        } catch (Exception e) {
            return false;
        }
    }

    static void start(Context c) {
        if (!License.ok(c)) return;
        Intent i = new Intent(c, NodeService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (Exception ignored) {
        }
    }

    /** Reinicia el servidor (para aplicar el cambio de modo local/PC). */
    static void restart(Context c) {
        if (!License.ok(c)) return;
        Intent i = new Intent(c, NodeService.class).setAction("restart");
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (Exception ignored) {
        }
    }

    /** Dirección del teléfono en la red WiFi para abrirla desde la PC, o "" si no hay WiFi. */
    static String lanUrl() {
        try {
            java.util.Enumeration<java.net.NetworkInterface> ifs = java.net.NetworkInterface.getNetworkInterfaces();
            while (ifs.hasMoreElements()) {
                java.net.NetworkInterface ni = ifs.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                String nm = ni.getName() == null ? "" : ni.getName().toLowerCase();
                if (nm.startsWith("rmnet") || nm.startsWith("ccmni")) continue; // datos móviles, no sirve para la PC
                for (InetAddress a : java.util.Collections.list(ni.getInetAddresses())) {
                    if (a instanceof java.net.Inet4Address && a.isSiteLocalAddress()) {
                        return "http://" + a.getHostAddress() + ":" + PORT;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    /** ¿Este teléfono admite el modo "Desde internet"? (64 bits y binario incluido). */
    static boolean netSupported(Context c) {
        if (!android.os.Process.is64Bit()) return false;
        return new File(new File(c.getApplicationInfo().nativeLibraryDir), "libcloudflared.so").exists();
    }

    /** Enlace público del túnel, o "" si aún no está listo o está apagado. */
    static String netUrl() {
        return tunnelUrl;
    }

    /** Motivo por el que no se pudo crear el enlace, o "" si todavía está intentando (ambas vías). */
    static String netError() {
        return tunnelFails >= TUNNEL_PROTOS.length && tunnelUrl.isEmpty() ? tunnelError : "";
    }

    /** Activa o desactiva el modo "Desde internet" y avisa al servicio. */
    static void setNet(Context c, boolean on) {
        c.getSharedPreferences("app", 0).edit().putBoolean("net", on).apply();
        if (!License.ok(c)) return;
        Intent i = new Intent(c, NodeService.class).setAction("net");
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (Exception ignored) {
        }
    }
}
