package de.schulassistent.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Der eigentliche Abgleich mit WebUntis. Läuft im Hintergrund (WorkManager) oder auf Knopfdruck.
 *
 * Ablauf: anmelden → Stundenplan, Hausaufgaben, Klausuren holen → abmelden →
 * alles als eine Datei (untis_daten.json) im privaten App-Speicher ablegen.
 * Die Web-Oberfläche der App liest diese Datei beim nächsten Öffnen und trägt alles in ihre Datenbank ein.
 * Bei neuen Hausaufgaben, Klausuren oder Ausfällen gibt es eine Benachrichtigung.
 */
public class UntisSync {
    static final String DATEI = "untis_daten.json";
    static final String STATUS = "untis_status";
    static final String ARBEIT = "untis_sync";
    static final String KANAL = "stundenplan";

    /** Abgleich ausführen. Wirft einen Fehler mit deutschem Text, wenn es nicht klappt. */
    public static synchronized void ausfuehren(Context ctx) throws Exception {
        SharedPreferences status = ctx.getSharedPreferences(STATUS, Context.MODE_PRIVATE);
        try {
            JSONObject daten = holen(ctx);
            schreiben(new File(ctx.getFilesDir(), DATEI), daten.toString());
            benachrichtigen(ctx, daten);
            status.edit().putLong("letzterSync", System.currentTimeMillis()).remove("letzterFehler").apply();
        } catch (Exception e) {
            String text = e instanceof UntisClient.UntisFehler ? e.getMessage()
                    : "Keine Verbindung zu WebUntis (" + e.getClass().getSimpleName() + ")";
            status.edit().putString("letzterFehler", text).putLong("fehlerZeit", System.currentTimeMillis()).apply();
            throw new UntisClient.UntisFehler(text);
        }
    }

    private static JSONObject holen(Context ctx) throws Exception {
        Schluesselbund.Zugang z = Schluesselbund.laden(ctx);
        if (z == null) throw new UntisClient.UntisFehler("Nicht bei WebUntis angemeldet.");

        UntisClient untis = new UntisClient(z.server, z.schule);
        untis.anmelden(z.benutzer, z.passwort);
        JSONArray hinweise = new JSONArray();
        JSONObject daten = new JSONObject().put("zeit", System.currentTimeMillis());
        try {
            // Stundenplan: 2 Wochen zurück (für die Fach-Zuordnung älterer Aufnahmen) bis 3 Wochen voraus
            JSONArray stunden = new JSONArray();
            JSONArray roh = untis.stundenplan(datumZahl(-14), datumZahl(21));
            for (int i = 0; i < roh.length(); i++) {
                JSONObject s = stundeUmwandeln(roh.getJSONObject(i));
                if (s != null) stunden.put(s);
            }
            daten.put("stunden", stunden);

            try {
                daten.put("hausaufgaben", hausaufgabenUmwandeln(untis.hausaufgaben(datumZahl(-14), datumZahl(60))));
            } catch (Exception e) {
                hinweise.put("Hausaufgaben nicht abrufbar: " + e.getMessage());
            }
            try {
                daten.put("klausuren", klausurenUmwandeln(untis.klausuren(datumZahl(-7), datumZahl(180))));
            } catch (Exception e) {
                hinweise.put("Klausuren nicht abrufbar: " + e.getMessage());
            }
        } finally {
            untis.abmelden();
        }
        daten.put("hinweise", hinweise);
        return daten;
    }

    // ---------- Umwandeln in ein einfaches Format für die App ----------

    private static JSONObject stundeUmwandeln(JSONObject s) throws Exception {
        JSONArray su = s.optJSONArray("su");
        JSONObject fach = su != null && su.length() > 0 ? su.getJSONObject(0) : null;
        String code = s.optString("code", "");
        if (fach == null && code.isEmpty()) return null; // z. B. Pausenaufsicht ohne Fach

        String art = "normal";
        if (code.equals("cancelled")) art = "entfall";
        else if (code.equals("irregular")) art = "vertretung";
        else if (hatAenderung(s, "ro") || hatAenderung(s, "te") || hatAenderung(s, "su")) art = "geaendert";

        JSONArray ro = s.optJSONArray("ro");
        List<String> info = new ArrayList<>();
        for (String feld : new String[]{"substText", "info", "lstext"}) {
            String t = s.optString(feld, "").trim();
            if (!t.isEmpty()) info.add(t);
        }
        return new JSONObject()
                .put("datum", datumText(s.getInt("date")))
                .put("beginn", uhrzeit(s.getInt("startTime")))
                .put("ende", uhrzeit(s.getInt("endTime")))
                .put("fach", fach != null ? fach.optString("name") : "")
                .put("fachLang", fach != null ? fach.optString("longname") : "")
                .put("raum", ro != null && ro.length() > 0 ? ro.getJSONObject(0).optString("name") : "")
                .put("art", art)
                .put("info", String.join(" · ", info));
    }

    // "orgid" heißt bei WebUntis: ursprünglich war hier etwas anderes (Raum, Lehrkraft, Fach)
    private static boolean hatAenderung(JSONObject s, String feld) {
        JSONArray liste = s.optJSONArray(feld);
        if (liste == null) return false;
        for (int i = 0; i < liste.length(); i++) {
            if (liste.optJSONObject(i) != null && liste.optJSONObject(i).has("orgid")) return true;
        }
        return false;
    }

    private static JSONArray hausaufgabenUmwandeln(JSONObject data) throws Exception {
        // Zu jeder Hausaufgabe gehört eine Unterrichtsstunde, darin steht das Fach
        Map<Integer, String> fachNachStunde = new HashMap<>();
        JSONArray lessons = data.optJSONArray("lessons");
        if (lessons != null) {
            for (int i = 0; i < lessons.length(); i++) {
                JSONObject l = lessons.getJSONObject(i);
                fachNachStunde.put(l.optInt("id"), l.optString("subject"));
            }
        }
        JSONArray liste = new JSONArray();
        JSONArray hw = data.optJSONArray("homeworks");
        if (hw == null) return liste;
        for (int i = 0; i < hw.length(); i++) {
            JSONObject h = hw.getJSONObject(i);
            String text = h.optString("text", "").trim();
            if (text.isEmpty()) continue;
            liste.put(new JSONObject()
                    .put("id", "hw-" + h.opt("id"))
                    .put("fach", fachNachStunde.containsKey(h.optInt("lessonId")) ? fachNachStunde.get(h.optInt("lessonId")) : "")
                    .put("datum", datumText(h.optInt("dueDate", h.optInt("date"))))
                    .put("gestellt", datumText(h.optInt("date")))
                    .put("text", text)
                    .put("bemerkung", h.optString("remark", "").trim())
                    .put("erledigt", h.optBoolean("completed", false)));
        }
        return liste;
    }

    private static JSONArray klausurenUmwandeln(JSONArray exams) throws Exception {
        JSONArray liste = new JSONArray();
        for (int i = 0; i < exams.length(); i++) {
            JSONObject e = exams.getJSONObject(i);
            liste.put(new JSONObject()
                    .put("id", "ex-" + e.opt("id"))
                    .put("fach", e.optString("subject", ""))
                    .put("datum", datumText(e.optInt("examDate")))
                    .put("beginn", e.has("startTime") ? uhrzeit(e.optInt("startTime")) : "")
                    .put("name", e.optString("name", "").trim())
                    .put("art", e.optString("examType", "").trim())
                    .put("text", e.optString("text", "").trim()));
        }
        return liste;
    }

    // ---------- Benachrichtigung bei Neuem ----------

    private static void benachrichtigen(Context ctx, JSONObject daten) throws Exception {
        SharedPreferences status = ctx.getSharedPreferences(STATUS, Context.MODE_PRIVATE);
        boolean ersterAbgleich = !status.contains("bekannt");
        Set<String> bekannt = new HashSet<>(status.getStringSet("bekannt", new HashSet<>()));
        Set<String> jetzt = new HashSet<>();
        List<String> neu = new ArrayList<>();

        JSONArray hw = daten.optJSONArray("hausaufgaben");
        for (int i = 0; hw != null && i < hw.length(); i++) {
            JSONObject h = hw.getJSONObject(i);
            String k = h.getString("id");
            jetzt.add(k);
            if (!bekannt.contains(k) && !h.optBoolean("erledigt")) neu.add("Hausaufgabe " + h.optString("fach") + ": " + kurz(h.optString("text")));
        }
        JSONArray ex = daten.optJSONArray("klausuren");
        for (int i = 0; ex != null && i < ex.length(); i++) {
            JSONObject e = ex.getJSONObject(i);
            String k = e.getString("id");
            jetzt.add(k);
            if (!bekannt.contains(k)) neu.add("Klausur " + e.optString("fach") + " am " + datumKurz(e.optString("datum")));
        }
        // Ausfälle und Vertretungen: nur für heute bis übermorgen melden
        String heute = datumText(datumZahl(0)), grenze = datumText(datumZahl(2));
        JSONArray st = daten.optJSONArray("stunden");
        for (int i = 0; st != null && i < st.length(); i++) {
            JSONObject s = st.getJSONObject(i);
            String art = s.optString("art");
            String datum = s.optString("datum");
            if (art.equals("normal") || datum.compareTo(heute) < 0 || datum.compareTo(grenze) > 0) continue;
            String k = "st-" + datum + "-" + s.optString("beginn") + "-" + s.optString("fach") + "-" + art;
            jetzt.add(k);
            if (!bekannt.contains(k)) {
                String was = art.equals("entfall") ? "Entfall" : art.equals("vertretung") ? "Vertretung" : "Änderung";
                neu.add(was + " " + s.optString("fach") + " am " + datumKurz(datum) + " um " + s.optString("beginn"));
            }
        }
        status.edit().putStringSet("bekannt", jetzt).apply();
        if (ersterAbgleich || neu.isEmpty()) return;

        // Ab Android 13 braucht eine Benachrichtigung eine Erlaubnis
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        kanalAnlegen(ctx);
        Intent oeffnen = new Intent(ctx, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tippen = PendingIntent.getActivity(ctx, 0, oeffnen, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.InboxStyle liste = new NotificationCompat.InboxStyle();
        for (int i = 0; i < Math.min(neu.size(), 6); i++) liste.addLine(neu.get(i));
        String titel = neu.size() == 1 ? "Neu in WebUntis" : neu.size() + " Neuigkeiten in WebUntis";
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, KANAL)
                .setSmallIcon(R.drawable.ic_benachrichtigung)
                .setContentTitle(titel)
                .setContentText(neu.get(0))
                .setStyle(liste)
                .setContentIntent(tippen)
                .setAutoCancel(true);
        NotificationManagerCompat.from(ctx).notify(1, b.build());
    }

    static void kanalAnlegen(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel kanal = new NotificationChannel(KANAL, "Stundenplan und Hausaufgaben", NotificationManager.IMPORTANCE_DEFAULT);
        kanal.setDescription("Neue Hausaufgaben, Klausuren, Ausfälle und Vertretungen aus WebUntis");
        ctx.getSystemService(NotificationManager.class).createNotificationChannel(kanal);
    }

    // ---------- Hintergrund-Abgleich planen ----------

    /** Plant den regelmäßigen Abgleich (nur mit Internet). minuten = 0 schaltet ihn ab. */
    public static void planen(Context ctx, int minuten) {
        WorkManager wm = WorkManager.getInstance(ctx);
        if (minuten <= 0) {
            wm.cancelUniqueWork(ARBEIT);
            return;
        }
        Constraints bedingungen = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        PeriodicWorkRequest arbeit = new PeriodicWorkRequest.Builder(UntisWorker.class, Math.max(15, minuten), TimeUnit.MINUTES)
                .setConstraints(bedingungen)
                .build();
        wm.enqueueUniquePeriodicWork(ARBEIT, ExistingPeriodicWorkPolicy.UPDATE, arbeit);
    }

    // ---------- Kleine Helfer ----------

    /** Heute + tage als Zahl wie WebUntis sie mag: 20261215 */
    static int datumZahl(int tage) {
        Calendar c = Calendar.getInstance();
        c.add(Calendar.DAY_OF_MONTH, tage);
        return c.get(Calendar.YEAR) * 10000 + (c.get(Calendar.MONTH) + 1) * 100 + c.get(Calendar.DAY_OF_MONTH);
    }

    /** 20261215 → "2026-12-15" */
    static String datumText(int zahl) {
        return String.format(Locale.ROOT, "%04d-%02d-%02d", zahl / 10000, (zahl / 100) % 100, zahl % 100);
    }

    /** 755 → "07:55" */
    static String uhrzeit(int zahl) {
        return String.format(Locale.ROOT, "%02d:%02d", zahl / 100, zahl % 100);
    }

    /** "2026-12-15" → "15.12." */
    private static String datumKurz(String iso) {
        return iso.length() == 10 ? iso.substring(8, 10) + "." + iso.substring(5, 7) + "." : iso;
    }

    private static String kurz(String text) {
        String t = text.replaceAll("\\s+", " ");
        return t.length() > 60 ? t.substring(0, 60) + " …" : t;
    }

    static void schreiben(File datei, String text) throws Exception {
        File temp = new File(datei.getPath() + ".neu");
        try (FileOutputStream aus = new FileOutputStream(temp)) {
            aus.write(text.getBytes(StandardCharsets.UTF_8));
        }
        if (!temp.renameTo(datei)) throw new Exception("Datei konnte nicht gespeichert werden");
    }

    static String lesen(File datei) throws Exception {
        if (!datei.exists()) return null;
        return new String(Files.readAllBytes(datei.toPath()), StandardCharsets.UTF_8);
    }
}
