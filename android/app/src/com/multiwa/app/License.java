package com.multiwa.app;

import android.content.Context;
import android.provider.Settings;

import java.security.MessageDigest;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Activación por celular: cada teléfono muestra su código y solo funciona con el código de activación
 * que le corresponde (lo crea el dueño con su generador). Pasar el APK a otro celular no basta.
 */
final class License {
    private static final String ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private License() {
    }

    static String deviceCode(Context c) {
        String id = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ANDROID_ID);
        if (id == null) id = "0";
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return group(enc(md.digest(("multiwa-dev|" + id).getBytes("UTF-8"))));
        } catch (Exception e) {
            return "AAAA-AAAA";
        }
    }

    static boolean ok(Context c) {
        if (!Secret.ENABLED) return true;
        return matches(c, c.getSharedPreferences("app", 0).getString("lic", ""));
    }

    static boolean activate(Context c, String code) {
        if (!matches(c, code)) return false;
        c.getSharedPreferences("app", 0).edit().putString("lic", norm(code)).apply();
        return true;
    }

    private static boolean matches(Context c, String code) {
        String want = expected(deviceCode(c));
        return want != null && !norm(code).isEmpty() && MessageDigest.isEqual(norm(code).getBytes(), want.getBytes());
    }

    private static String expected(String device) {
        try {
            byte[] k = new byte[Secret.K.length];
            for (int i = 0; i < k.length; i++) k[i] = (byte) (Secret.K[i] ^ Secret.M[i % Secret.M.length]);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(k, "HmacSHA256"));
            return enc(mac.doFinal(norm(device).getBytes("UTF-8")));
        } catch (Exception e) {
            return null;
        }
    }

    static String norm(String s) {
        StringBuilder b = new StringBuilder();
        for (char ch : String.valueOf(s).toUpperCase().toCharArray()) {
            if (ABC.indexOf(ch) >= 0) b.append(ch);
        }
        return b.toString();
    }

    /** Primeros 40 bits como 8 letras. */
    private static String enc(byte[] h) {
        long v = 0;
        for (int i = 0; i < 5; i++) v = (v << 8) | (h[i] & 0xff);
        char[] out = new char[8];
        for (int i = 7; i >= 0; i--) {
            out[i] = ABC.charAt((int) (v & 31));
            v >>= 5;
        }
        return new String(out);
    }

    static String group(String s) {
        return s.length() == 8 ? s.substring(0, 4) + "-" + s.substring(4) : s;
    }
}
