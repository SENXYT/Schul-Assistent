package de.schulassistent.app;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Empfängt Inhalte aus dem Android-Teilen-Menü: Text (z. B. aus einer Notiz-App)
 * und Audiodateien (z. B. aus dem Samsung-Diktiergerät).
 * In JavaScript erreichbar als Plugin "Teilen" (siehe src/lib/teilen.ts).
 *
 * Audio: Die Datei wird nur kurz in den Zwischenspeicher der App kopiert, damit die Web-Oberfläche
 * sie an Groq Whisper schicken kann, und danach sofort gelöscht (aufraeumen). Sie wird nie aufbewahrt.
 */
@CapacitorPlugin(name = "Teilen")
public class TeilenPlugin extends Plugin {
    // Höchstgröße für Groq Whisper (kostenloser Tarif): 25 MB
    private static final long MAX_GROESSE = 25L * 1024 * 1024;

    // Was gerade geteilt wurde und noch nicht abgeholt ist
    private Intent wartend;
    private long geteiltUm;

    @Override
    public void load() {
        aufraeumenIntern(); // Reste von früher wegräumen
        pruefen(getActivity().getIntent(), false);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        pruefen(intent, true);
    }

    private void pruefen(Intent intent, boolean melden) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        wartend = new Intent(intent);
        geteiltUm = System.currentTimeMillis();
        // Als "erledigt" markieren, damit es beim Drehen des Bildschirms nicht doppelt verarbeitet wird
        intent.setAction(null);
        if (melden) notifyListeners("geteilt", new JSObject(), true);
    }

    /** Holt das Geteilte ab (oder {art: "nichts"}). Danach ist es weg. */
    @PluginMethod
    public void holeGeteiltes(PluginCall call) {
        Intent intent = wartend;
        wartend = null;
        JSObject ergebnis = new JSObject();
        if (intent == null) {
            ergebnis.put("art", "nichts");
            call.resolve(ergebnis);
            return;
        }
        ergebnis.put("geteiltUm", geteiltUm);
        String typ = intent.getType() != null ? intent.getType() : "";
        Uri datei = intent.getParcelableExtra(Intent.EXTRA_STREAM);

        try {
            if (datei != null && (typ.startsWith("audio/") || typ.equals("application/ogg") || typ.startsWith("video/"))) {
                String name = "aufnahme";
                long groesse = -1;
                try (Cursor c = getContext().getContentResolver().query(datei, null, null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                        int g = c.getColumnIndex(OpenableColumns.SIZE);
                        if (n >= 0 && c.getString(n) != null) name = c.getString(n);
                        if (g >= 0 && !c.isNull(g)) groesse = c.getLong(g);
                        // Wann wurde die Aufnahme gemacht? (nicht jede App liefert das)
                        for (String spalte : new String[]{"last_modified", "date_modified", "date_added"}) {
                            int s = c.getColumnIndex(spalte);
                            if (s >= 0 && !c.isNull(s)) {
                                long wert = c.getLong(s);
                                ergebnis.put("aufgenommenUm", wert < 100000000000L ? wert * 1000 : wert); // Sekunden → ms
                                break;
                            }
                        }
                    }
                }
                ergebnis.put("art", "audio");
                ergebnis.put("name", name);
                ergebnis.put("mime", typ);
                if (groesse > MAX_GROESSE) {
                    ergebnis.put("zuGross", true);
                    ergebnis.put("groesse", groesse);
                    call.resolve(ergebnis);
                    return;
                }
                File ordner = new File(getContext().getCacheDir(), "geteilt");
                ordner.mkdirs();
                File ziel = new File(ordner, "audio-" + System.currentTimeMillis() + endung(name));
                long kopiert = 0;
                try (InputStream ein = getContext().getContentResolver().openInputStream(datei);
                     OutputStream aus = new FileOutputStream(ziel)) {
                    byte[] puffer = new byte[65536];
                    int n;
                    while ((n = ein.read(puffer)) > 0) {
                        kopiert += n;
                        if (kopiert > MAX_GROESSE) break;
                        aus.write(puffer, 0, n);
                    }
                }
                if (kopiert > MAX_GROESSE) {
                    ziel.delete();
                    ergebnis.put("zuGross", true);
                    ergebnis.put("groesse", kopiert);
                } else {
                    ergebnis.put("pfad", ziel.getAbsolutePath());
                    ergebnis.put("groesse", kopiert);
                }
            } else {
                // Text (auch Links). Manche Apps schicken einen Betreff mit.
                CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
                if (text == null && datei != null && typ.startsWith("text/")) {
                    // Textdatei statt Text
                    try (InputStream ein = getContext().getContentResolver().openInputStream(datei)) {
                        java.io.ByteArrayOutputStream puffer = new java.io.ByteArrayOutputStream();
                        byte[] stueck = new byte[8192];
                        int n;
                        // höchstens 1 MB Text
                        while ((n = ein.read(stueck)) > 0 && puffer.size() < 1_000_000) puffer.write(stueck, 0, n);
                        text = puffer.toString("UTF-8");
                    }
                }
                if (text == null) {
                    ergebnis.put("art", "unbekannt");
                    ergebnis.put("mime", typ);
                } else {
                    ergebnis.put("art", "text");
                    ergebnis.put("text", text.toString());
                    String betreff = intent.getStringExtra(Intent.EXTRA_SUBJECT);
                    if (betreff != null) ergebnis.put("betreff", betreff);
                }
            }
            call.resolve(ergebnis);
        } catch (Exception e) {
            call.reject("Die geteilte Datei konnte nicht gelesen werden: " + e.getMessage());
        }
    }

    /** Löscht die kopierte Audiodatei wieder (nach dem Umwandeln in Text). */
    @PluginMethod
    public void aufraeumen(PluginCall call) {
        aufraeumenIntern();
        call.resolve();
    }

    private void aufraeumenIntern() {
        File[] reste = new File(getContext().getCacheDir(), "geteilt").listFiles();
        if (reste != null) for (File f : reste) f.delete();
    }

    private static String endung(String name) {
        int punkt = name.lastIndexOf('.');
        return punkt >= 0 ? name.substring(punkt).toLowerCase() : ".m4a";
    }
}
