package com.multiwa.app;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.charset.Charset;
import java.security.MessageDigest;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Cifrado del servidor. La llave para descifrar NO está en el APK: llega dentro del código de
 * activación que crea el dueño y queda atada a ESTE teléfono. Sin ese código, el servidor queda
 * como un bloque cifrado que no se puede leer ni ejecutar.
 */
final class Crypto {
    private static final String ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    static final Charset UTF8 = Charset.forName("UTF-8");

    private Crypto() {
    }

    static byte[] sha256(byte[] b) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(b);
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    static byte[] concat(byte[] a, byte[] b) {
        byte[] r = new byte[a.length + b.length];
        System.arraycopy(a, 0, r, 0, a.length);
        System.arraycopy(b, 0, r, a.length, b.length);
        return r;
    }

    static String norm(String s) {
        StringBuilder b = new StringBuilder();
        for (char ch : String.valueOf(s).toUpperCase().toCharArray()) {
            if (ABC.indexOf(ch) >= 0) b.append(ch);
        }
        return b.toString();
    }

    /** 5 bytes -> 8 letras (bloques base32). */
    static String b32enc(byte[] buf) {
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < buf.length; i += 5) {
            long v = 0;
            for (int j = 0; j < 5; j++) v = (v << 8) | (i + j < buf.length ? buf[i + j] & 0xff : 0);
            char[] s = new char[8];
            for (int k = 7; k >= 0; k--) {
                s[k] = ABC.charAt((int) (v & 31));
                v >>= 5;
            }
            out.append(s);
        }
        return out.toString();
    }

    static byte[] b32dec(String str) {
        String s = norm(str);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (int i = 0; i < s.length(); i += 8) {
            BigInteger v = BigInteger.ZERO;
            for (int k = 0; k < 8; k++) {
                int idx = i + k < s.length() ? ABC.indexOf(s.charAt(i + k)) : 0;
                v = v.shiftLeft(5).or(BigInteger.valueOf(idx));
            }
            for (int j = 4; j >= 0; j--) out.write(v.shiftRight(8 * j).and(BigInteger.valueOf(255)).intValue());
        }
        return out.toByteArray();
    }

    static String group(String s) {
        return s.length() == 8 ? s.substring(0, 4) + "-" + s.substring(4) : s;
    }

    static byte[] unlockKey(String deviceCode) {
        return sha256(concat("multiwa-unlock-v1".getBytes(UTF8), norm(deviceCode).getBytes(UTF8)));
    }

    static byte[] gcmDecrypt(byte[] key, byte[] blob) throws Exception {
        byte[] iv = new byte[12];
        System.arraycopy(blob, 0, iv, 0, 12);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        return c.doFinal(blob, 12, blob.length - 12);
    }

    /** Del código de activación saca la llave del servidor (solo sirve en el teléfono para el que se hizo). */
    static byte[] keyFromToken(String token, String deviceCode) throws Exception {
        return gcmDecrypt(unlockKey(deviceCode), b32dec(token));
    }
}
