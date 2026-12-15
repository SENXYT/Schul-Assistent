package de.schulassistent.app;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;

/**
 * Verbindung zwischen der Web-Oberfläche und dem WebUntis-Abgleich.
 * In JavaScript erreichbar als Plugin "Untis" (siehe src/lib/untis.ts).
 */
@CapacitorPlugin(
        name = "Untis",
        permissions = @Permission(alias = "benachrichtigungen", strings = {Manifest.permission.POST_NOTIFICATIONS})
)
public class UntisPlugin extends Plugin {

    @Override
    public void load() {
        // Ist schon jemand angemeldet? Dann den Hintergrund-Abgleich sicher eingeplant lassen.
        if (Schluesselbund.laden(getContext()) != null) UntisSync.planen(getContext(), intervall());
    }

    private SharedPreferences status() {
        return getContext().getSharedPreferences(UntisSync.STATUS, Context.MODE_PRIVATE);
    }

    private int intervall() {
        return status().getInt("intervall", 60);
    }

    @PluginMethod
    public void schuleSuchen(PluginCall call) {
        String suche = call.getString("suche", "").trim();
        if (suche.length() < 3) {
            call.reject("Bitte mindestens 3 Buchstaben eingeben.");
            return;
        }
        new Thread(() -> {
            try {
                JSONArray schulen = UntisClient.schuleSuchen(suche);
                JSArray liste = new JSArray();
                for (int i = 0; i < schulen.length(); i++) {
                    JSONObject s = schulen.getJSONObject(i);
                    JSObject eintrag = new JSObject();
                    eintrag.put("name", s.optString("displayName"));
                    eintrag.put("ort", s.optString("address"));
                    eintrag.put("server", s.optString("server"));
                    eintrag.put("schule", s.optString("loginName"));
                    liste.put(eintrag);
                }
                JSObject ergebnis = new JSObject();
                ergebnis.put("schulen", liste);
                call.resolve(ergebnis);
            } catch (Exception e) {
                call.reject(text(e));
            }
        }).start();
    }

    @PluginMethod
    public void anmelden(PluginCall call) {
        Schluesselbund.Zugang z = new Schluesselbund.Zugang();
        z.server = call.getString("server", "").trim();
        z.schule = call.getString("schule", "").trim();
        z.benutzer = call.getString("benutzer", "").trim();
        z.passwort = call.getString("passwort", "");
        if (z.server.isEmpty() || z.schule.isEmpty() || z.benutzer.isEmpty() || z.passwort.isEmpty()) {
            call.reject("Bitte Schule, Benutzername und Passwort angeben.");
            return;
        }
        new Thread(() -> {
            try {
                // Erst ausprobieren, dann speichern: so landen nur funktionierende Daten im Speicher
                UntisClient probe = new UntisClient(z.server, z.schule);
                probe.anmelden(z.benutzer, z.passwort);
                probe.abmelden();
                Schluesselbund.speichern(getContext(), z);
                status().edit().remove("bekannt").remove("letzterFehler").apply();
                UntisSync.ausfuehren(getContext());
                UntisSync.planen(getContext(), intervall());
                call.resolve();
            } catch (Exception e) {
                call.reject(text(e));
            }
        }).start();
    }

    @PluginMethod
    public void abmelden(PluginCall call) {
        Schluesselbund.loeschen(getContext());
        UntisSync.planen(getContext(), 0);
        status().edit().clear().apply();
        new File(getContext().getFilesDir(), UntisSync.DATEI).delete();
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        Schluesselbund.Zugang z = Schluesselbund.laden(getContext());
        JSObject ergebnis = new JSObject();
        ergebnis.put("angemeldet", z != null);
        if (z != null) {
            ergebnis.put("server", z.server);
            ergebnis.put("schule", z.schule);
            ergebnis.put("benutzer", z.benutzer);
        }
        ergebnis.put("intervall", intervall());
        ergebnis.put("letzterSync", status().getLong("letzterSync", 0));
        ergebnis.put("letzterFehler", status().getString("letzterFehler", ""));
        ergebnis.put("benachrichtigungen", Build.VERSION.SDK_INT < 33
                || getPermissionState("benachrichtigungen") == PermissionState.GRANTED);
        call.resolve(ergebnis);
    }

    @PluginMethod
    public void synchronisieren(PluginCall call) {
        new Thread(() -> {
            try {
                UntisSync.ausfuehren(getContext());
                call.resolve();
            } catch (Exception e) {
                call.reject(text(e));
            }
        }).start();
    }

    /** Die zuletzt geholten Daten (als JSON-Text) oder null */
    @PluginMethod
    public void holeDaten(PluginCall call) {
        try {
            JSObject ergebnis = new JSObject();
            ergebnis.put("daten", UntisSync.lesen(new File(getContext().getFilesDir(), UntisSync.DATEI)));
            call.resolve(ergebnis);
        } catch (Exception e) {
            call.reject(text(e));
        }
    }

    @PluginMethod
    public void setzeIntervall(PluginCall call) {
        int minuten = call.getInt("minuten", 60);
        status().edit().putInt("intervall", minuten).apply();
        if (Schluesselbund.laden(getContext()) != null) UntisSync.planen(getContext(), minuten);
        call.resolve();
    }

    @PluginMethod
    public void benachrichtigungenErlauben(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("benachrichtigungen") == PermissionState.GRANTED) {
            UntisSync.kanalAnlegen(getContext());
            JSObject ok = new JSObject();
            ok.put("erlaubt", true);
            call.resolve(ok);
        } else {
            requestPermissionForAlias("benachrichtigungen", call, "nachErlaubnis");
        }
    }

    @PermissionCallback
    private void nachErlaubnis(PluginCall call) {
        boolean erlaubt = getPermissionState("benachrichtigungen") == PermissionState.GRANTED;
        if (erlaubt) UntisSync.kanalAnlegen(getContext());
        JSObject ergebnis = new JSObject();
        ergebnis.put("erlaubt", erlaubt);
        call.resolve(ergebnis);
    }

    private static String text(Exception e) {
        if (e instanceof UntisClient.UntisFehler) return e.getMessage();
        if (e instanceof java.net.UnknownHostException) return "Server nicht gefunden. Internet an? Stimmt die Schule?";
        if (e instanceof java.net.SocketTimeoutException) return "WebUntis antwortet nicht (Zeitüberschreitung).";
        return "Fehler: " + e.getClass().getSimpleName() + (e.getMessage() != null ? " – " + e.getMessage() : "");
    }
}
