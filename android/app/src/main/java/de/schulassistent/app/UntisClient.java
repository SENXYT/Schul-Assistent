package de.schulassistent.app;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Spricht direkt mit WebUntis – ohne eigenen Server, nur von diesem Gerät aus.
 * Benutzt die offizielle JSON-RPC-Schnittstelle (Anmeldung, Stundenplan) und die
 * Schnittstellen, die auch die WebUntis-Webseite nutzt (Hausaufgaben, Klausuren).
 */
public class UntisClient {

    /** Fehler mit verständlichem deutschem Text */
    public static class UntisFehler extends Exception {
        public UntisFehler(String text) { super(text); }
    }

    private final String server; // z. B. "nessa.webuntis.com"
    private final String schule; // Anmeldename der Schule, z. B. "gym-lindlar"
    private String sitzung; // JSESSIONID nach der Anmeldung
    private String token; // Zusatz-Ausweis für die neueren Schnittstellen (falls vorhanden)
    public int personId, personTyp;

    public UntisClient(String server, String schule) {
        // Falls jemand die ganze Adresse einfügt: nur den Servernamen behalten
        this.server = server.replaceAll("^https?://", "").replaceAll("/.*$", "").trim();
        this.schule = schule.trim();
    }

    // ---------- Schulsuche (ohne Anmeldung) ----------

    /** Sucht Schulen nach Name oder Ort. Gibt die Liste "schools" zurück. */
    public static JSONArray schuleSuchen(String suche) throws Exception {
        JSONObject anfrage = new JSONObject()
                .put("id", "schulsuche-" + System.currentTimeMillis())
                .put("method", "searchSchool")
                .put("jsonrpc", "2.0")
                .put("params", new JSONArray().put(new JSONObject().put("search", suche)));
        String antwort = senden("https://mobile.webuntis.com/ms/schoolquery2", "POST", anfrage.toString(), null, null);
        JSONObject json = new JSONObject(antwort);
        if (json.has("error")) {
            int code = json.getJSONObject("error").optInt("code");
            if (code == -6003) throw new UntisFehler("Zu viele Treffer. Bitte genauer suchen (z. B. Schulname und Ort).");
            throw new UntisFehler("Schulsuche fehlgeschlagen: " + json.getJSONObject("error").optString("message"));
        }
        return json.getJSONObject("result").optJSONArray("schools") != null
                ? json.getJSONObject("result").getJSONArray("schools") : new JSONArray();
    }

    // ---------- Anmelden / Abmelden ----------

    public void anmelden(String benutzer, String passwort) throws Exception {
        JSONObject params = new JSONObject().put("user", benutzer).put("password", passwort).put("client", "Schul-Assistent");
        JSONObject ergebnis = rpc("authenticate", params).getJSONObject("result");
        sitzung = ergebnis.getString("sessionId");
        personId = ergebnis.optInt("personId");
        personTyp = ergebnis.optInt("personType");
        // Neuere Schnittstellen wollen zusätzlich einen Ausweis (Token). Klappt das nicht, geht es oft auch ohne.
        try {
            token = senden(basis() + "/WebUntis/api/token/new", "GET", null, cookies(), null).trim();
            if (token.startsWith("{") || token.startsWith("<") || token.length() > 4000) token = null;
        } catch (Exception e) {
            token = null;
        }
    }

    public void abmelden() {
        try {
            rpc("logout", new JSONObject());
        } catch (Exception ignoriert) {
            // egal: die Sitzung läuft sowieso bald ab
        }
    }

    // ---------- Daten holen ----------

    /** Stundenplan der angemeldeten Person (mit Ausfällen und Vertretungen) */
    public JSONArray stundenplan(int vonDatum, int bisDatum) throws Exception {
        if (personTyp == 0 || personId == 0) {
            throw new UntisFehler("WebUntis hat keinen persönlichen Stundenplan für dieses Konto geliefert.");
        }
        JSONObject optionen = new JSONObject()
                .put("element", new JSONObject().put("id", personId).put("type", personTyp))
                .put("startDate", vonDatum)
                .put("endDate", bisDatum)
                .put("showSubstText", true)
                .put("showInfo", true)
                .put("showLsText", true)
                .put("subjectFields", new JSONArray().put("id").put("name").put("longname"))
                .put("roomFields", new JSONArray().put("id").put("name"));
        return rpc("getTimetable", new JSONObject().put("options", optionen)).getJSONArray("result");
    }

    /** Hausaufgaben (wie auf der WebUntis-Webseite). Gibt das Feld "data" zurück. */
    public JSONObject hausaufgaben(int vonDatum, int bisDatum) throws Exception {
        String adresse = basis() + "/WebUntis/api/homeworks/lessons?startDate=" + vonDatum + "&endDate=" + bisDatum;
        return new JSONObject(senden(adresse, "GET", null, cookies(), token)).getJSONObject("data");
    }

    /** Klausuren/Prüfungen. Gibt die Liste "exams" zurück. */
    public JSONArray klausuren(int vonDatum, int bisDatum) throws Exception {
        String adresse = basis() + "/WebUntis/api/exams?startDate=" + vonDatum + "&endDate=" + bisDatum
                + "&klasseId=-1&withGrades=true";
        JSONObject json = new JSONObject(senden(adresse, "GET", null, cookies(), token));
        JSONObject data = json.optJSONObject("data");
        if (data == null || data.optJSONArray("exams") == null) return new JSONArray();
        return data.getJSONArray("exams");
    }

    // ---------- Technik ----------

    private String basis() {
        return "https://" + server;
    }

    private String cookies() {
        String schulname = "_" + Base64.encodeToString(schule.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        return "JSESSIONID=" + sitzung + "; schoolname=\"" + schulname + "\"";
    }

    private JSONObject rpc(String methode, JSONObject params) throws Exception {
        JSONObject anfrage = new JSONObject()
                .put("id", "sa-" + System.currentTimeMillis())
                .put("method", methode)
                .put("params", params)
                .put("jsonrpc", "2.0");
        String adresse = basis() + "/WebUntis/jsonrpc.do?school=" + URLEncoder.encode(schule, "UTF-8");
        JSONObject json = new JSONObject(senden(adresse, "POST", anfrage.toString(), sitzung != null ? cookies() : null, null));
        if (json.has("error")) {
            JSONObject f = json.getJSONObject("error");
            throw new UntisFehler(fehlerText(f.optInt("code"), f.optString("message")));
        }
        return json;
    }

    // Bekannte WebUntis-Fehlercodes in verständliches Deutsch übersetzen
    private static String fehlerText(int code, String nachricht) {
        switch (code) {
            case -8500: return "Schule nicht gefunden. Bitte die Schule neu suchen.";
            case -8504: return "Benutzername oder Passwort falsch.";
            case -8520: return "Nicht (mehr) angemeldet. Bitte neu anmelden.";
            case -8509: return "Dieses Konto darf das bei WebUntis nicht abrufen (keine Berechtigung).";
            case -8998: return "WebUntis ist gerade nicht erreichbar (Wartung).";
            default: return "WebUntis meldet: " + nachricht + " (" + code + ")";
        }
    }

    /** Einfache HTTP-Anfrage. Gibt den Text der Antwort zurück. */
    static String senden(String adresse, String methode, String inhalt, String cookies, String token) throws Exception {
        HttpURLConnection v = (HttpURLConnection) new URL(adresse).openConnection();
        v.setRequestMethod(methode);
        v.setConnectTimeout(20000);
        v.setReadTimeout(30000);
        v.setRequestProperty("Accept", "application/json");
        v.setRequestProperty("User-Agent", "Schul-Assistent");
        if (cookies != null) v.setRequestProperty("Cookie", cookies);
        if (token != null) v.setRequestProperty("Authorization", "Bearer " + token);
        if (inhalt != null) {
            v.setDoOutput(true);
            v.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            try (OutputStream aus = v.getOutputStream()) {
                aus.write(inhalt.getBytes(StandardCharsets.UTF_8));
            }
        }
        int status = v.getResponseCode();
        InputStream ein = status >= 400 ? v.getErrorStream() : v.getInputStream();
        String text = "";
        if (ein != null) {
            ByteArrayOutputStream puffer = new ByteArrayOutputStream();
            byte[] stueck = new byte[8192];
            int n;
            while ((n = ein.read(stueck)) > 0) puffer.write(stueck, 0, n);
            ein.close();
            text = puffer.toString("UTF-8");
        }
        v.disconnect();
        if (status == 401 || status == 403) throw new UntisFehler("WebUntis hat den Zugriff abgelehnt (" + status + ").");
        if (status == 404) throw new UntisFehler("Adresse bei WebUntis nicht gefunden (404). Stimmt der Server?");
        if (status >= 400) throw new UntisFehler("WebUntis-Fehler " + status);
        return text;
    }
}
