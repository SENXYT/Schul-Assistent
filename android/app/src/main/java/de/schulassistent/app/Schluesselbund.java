package de.schulassistent.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Speichert die WebUntis-Zugangsdaten verschlüsselt auf dem Gerät.
 * Der Schlüssel zum Verschlüsseln liegt im Android Keystore (sicherer Bereich des Geräts)
 * und kann nicht ausgelesen werden – auch nicht von der App selbst, sie kann ihn nur benutzen.
 * Die Zugangsdaten verlassen das Gerät nur in Richtung WebUntis.
 */
public class Schluesselbund {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "schulassistent_untis";
    private static final String DATEI = "untis_zugang";

    private static SecretKey schluessel() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(ALIAS, null)).getSecretKey();
        }
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return gen.generateKey();
    }

    // Text verschlüsseln → "IV:Geheimtext" (beides Base64)
    private static String verschluesseln(String text) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, schluessel());
        byte[] daten = c.doFinal(text.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(daten, Base64.NO_WRAP);
    }

    private static String entschluesseln(String gespeichert) throws Exception {
        String[] teile = gespeichert.split(":", 2);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, schluessel(), new GCMParameterSpec(128, Base64.decode(teile[0], Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(teile[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    /** Zugangsdaten (Server, Schule, Benutzer, Passwort) */
    public static class Zugang {
        public String server, schule, benutzer, passwort;
    }

    public static void speichern(Context ctx, Zugang z) throws Exception {
        prefs(ctx).edit()
                .putString("server", z.server)
                .putString("schule", z.schule)
                .putString("benutzer", z.benutzer)
                .putString("passwort", verschluesseln(z.passwort)) // nur das Passwort ist wirklich geheim
                .apply();
    }

    /** Gibt null zurück, wenn nichts gespeichert ist (oder nicht mehr entschlüsselt werden kann). */
    public static Zugang laden(Context ctx) {
        SharedPreferences p = prefs(ctx);
        String pw = p.getString("passwort", null);
        if (pw == null) return null;
        try {
            Zugang z = new Zugang();
            z.server = p.getString("server", "");
            z.schule = p.getString("schule", "");
            z.benutzer = p.getString("benutzer", "");
            z.passwort = entschluesseln(pw);
            return z;
        } catch (Exception e) {
            return null;
        }
    }

    public static void loeschen(Context ctx) {
        prefs(ctx).edit().clear().apply();
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(DATEI, Context.MODE_PRIVATE);
    }
}
