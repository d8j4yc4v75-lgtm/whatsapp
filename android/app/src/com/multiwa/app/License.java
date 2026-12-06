package com.multiwa.app;

import android.content.Context;
import android.provider.Settings;

/**
 * Activación por teléfono. Cada celular muestra su código; con él, el dueño genera un código de
 * activación que trae (cifrada y atada a ese celular) la llave del servidor. Sin un código válido,
 * el servidor no se puede descifrar: no funciona ni se puede leer el código fuente.
 */
final class License {

    private License() {
    }

    static boolean enabled() {
        return Secret.ENABLED;
    }

    static String deviceCode(Context c) {
        String id = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ANDROID_ID);
        return deviceCode(id == null ? "0" : id);
    }

    static String deviceCode(String androidId) {
        byte[] h = Crypto.sha256(("multiwa-dev|" + androidId).getBytes(Crypto.UTF8));
        byte[] first = new byte[5];
        System.arraycopy(h, 0, first, 0, 5);
        return Crypto.group(Crypto.b32enc(first));
    }

    static boolean ok(Context c) {
        if (!Secret.ENABLED) return true;
        return key(c) != null;
    }

    /** Devuelve la llave del servidor si hay un código de activación válido guardado, o null. */
    static byte[] key(Context c) {
        if (!Secret.ENABLED) return null;
        String tok = c.getSharedPreferences("app", 0).getString("tok", "");
        return tok.isEmpty() ? null : keyIfValid(c, tok);
    }

    static boolean activate(Context c, String token) {
        byte[] k = keyIfValid(c, token);
        if (k == null) return false;
        c.getSharedPreferences("app", 0).edit().putString("tok", Crypto.norm(token)).apply();
        return true;
    }

    /** Comprueba el código contra un bloque de prueba (assets/app.chk). Rápido, no descifra todo el servidor. */
    private static byte[] keyIfValid(Context c, String token) {
        try {
            byte[] k = Crypto.keyFromToken(token, deviceCode(c));
            byte[] chk = readAsset(c, "app.chk");
            if (chk == null) return null;
            byte[] plain = Crypto.gcmDecrypt(k, chk);
            return "multiwa-ok".equals(new String(plain, Crypto.UTF8)) ? k : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static byte[] readAsset(Context c, String name) {
        try (java.io.InputStream in = c.getAssets().open(name)) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            return out.toByteArray();
        } catch (Exception e) {
            return null;
        }
    }
}
