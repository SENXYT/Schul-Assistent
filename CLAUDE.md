# Schul-Assistent

KI-Lernassistent für die Schule (Oberstufe NRW). Nur privat, nicht für App-Stores.
Der Nutzer ist Programmier-Anfänger und hat nur ein Android-Tablet: alles einfach und auf Deutsch erklären.

## Technik
- Eine Codebasis: Vite + React + TypeScript, ab Schritt 9 zusätzlich Capacitor.
- Web-App (PWA) muss in Safari auf dem iPad perfekt laufen: Touch, Querformat, Split View, Homescreen, offline (außer KI).
- Android-App (APK) ab Schritt 9 über Capacitor mit nativen Extras.
- Daten nur lokal in IndexedDB (Dexie), Export/Import als JSON. Dunkelmodus.
- Navigation mit HashRouter (wegen GitHub Pages). Veröffentlichung: GitHub Actions → GitHub Pages
  (https://senxyt.github.io/Schul-Assistent/).
- KI über "Provider-Router": Gemini, Groq, Mistral, OpenRouter. Bei 429/Fehler nächster Anbieter.
  Bilder nur an Anbieter mit Bildverständnis.
- API-Schlüssel nur lokal in den Einstellungen, NIE im Code/Repo und nie im JSON-Export.
- Limits sparen: Bilder verkleinern, Texte kürzen, Antworten cachen, Zähler pro Anbieter.
- KI-Antworten mit Markdown + KaTeX darstellen.
- Aufnahmen nur manuell gestartet, sichtbare Anzeige, Audio nie speichern.
- Plattform-Erkennung (src/lib/platform.ts): nicht verfügbare Funktionen ausblenden und erklären.

## Design (immer einhalten!)
Schlicht, altmodisch, warme Töne – wie ein gutes Schulheft. Soll NICHT nach "KI-App" aussehen.
- Farben nur über die CSS-Variablen in src/styles.css (Papier #f3ecdf, Tinte #2e241b, Akzent Rostbraun #8e3b1f;
  Dunkelmodus in warmem Dunkelbraun). Fächerfarben nur aus FACH_FARBEN (src/lib/farben.ts, gedeckte Töne).
- Serifenschrift (var(--schrift)), Ecken 3px, dünne Linien statt Schatten, h2 in Kapitälchen.
- KEINE Emojis (auch nicht in Knöpfen/Meldungen), keine Verläufe, kein Glitzer/Funkeln, keine Animationen,
  keine bunten Flächen: Fächerfarbe nur als kleines Quadrat oder linker Randstreifen.
- Knöpfe mit Text statt Symbolen; Meldungen als Text ("Fehler: …") in .meldung.
- Touch: Tippflächen mindestens 44–48px hoch, Eingabefelder 16px Schrift (sonst zoomt Safari).

## Ordner
- src/pages: eine Datei pro Seite
- src/components: wiederverwendbare Teile (z. B. Layout)
- src/db: Datenbank (db.ts) und Sicherung (backup.ts)
- src/lib: Helfer (Theme, Plattform)

## Fahrplan
1. Einrichtung
2. KI-Router + Einstellungen
3. Fächer + Stundenplan (aktuelles Fach per Uhrzeit)
4. Mitschrift + Spracheingabe
5. Screenshot-Frage + Tutor-Modus + Schnell-Knopf
6. Zusammenfassung + Hausaufgaben/Termine + globale Suche
7. Lernkarten (SM-2)
8. Klausurplaner
9. Android-App (Capacitor, APK über GitHub Actions, Teilen-Funktion, native Spracherkennung)
10. Schwebende Blase über anderen Apps
11. Live-Bildschirm (MediaProjection + lokale Texterkennung mit ML Kit)

Später: Abi-Rechner NRW, Operatoren-Trainer, Probeklausuren, Wochenrückblick, Vokabeln, mündliche Prüfung.

## Arbeitsregeln
- Pro Sitzung nur EIN Fahrplan-Schritt.
- Code einfach halten und auf Deutsch kommentieren.
- Nur die Dateien lesen, die für den Schritt nötig sind.
- Vor dem Hochladen `npm run build` ausführen, er muss fehlerfrei durchlaufen.
- Am Ende: hochladen (veröffentlicht automatisch), Link geben, sagen was auf Android und iPad zu testen ist,
  und unter STAND 2–3 Zeilen ergänzen (was fertig ist, offene Probleme).
- Hochladen heißt: nach fehlerfreiem `npm run build` und eigenem Test im Browser direkt in `main` pushen
  (der Nutzer erlaubt das ausdrücklich, ohne jedes Mal nachzufragen). Danach prüfen, ob die Veröffentlichung
  (GitHub Actions) erfolgreich war. Der Nutzer testet auf dem echten Gerät, Fehler werden danach behoben.
- Wenn etwas auf einer Plattform nicht geht: ehrlich sagen und eine Alternative vorschlagen.

## Stand
- Schritt 1 fertig: Gerüst, PWA (Manifest, Offline, iPad-Homescreen), Dexie-Datenbank mit Tabellen
  faecher/notizen/karten/termine/einstellungen, Export/Import (Einstellungen), Dunkelmodus, Navigation, Pages-Deploy.
- Schritt 2 fertig: KI-Router (src/lib/ki: Gemini/Groq/Mistral/OpenRouter, Reihenfolge, Wechsel bei 429/Fehler,
  Bild-Verkleinerung, Text-Kürzung, Antwort-Cache in Tabelle kiCache, Tageszähler + eigenes Limit), Einstellungen
  mit Schlüsseln (geheim_*), Test-Knopf, Testfeld mit Markdown + KaTeX (src/components/Markdown.tsx).
- Schritt 3 fertig: Fächer anlegen/ändern/löschen (Name, GK/LK, Farbe), Stundenplan Mo–Fr (Tabelle `stunden`, DB-Version 3,
  Doppelstunde, Raum), änderbares Zeitraster (Einstellung `stundenRaster`), "Jetzt"-Karte auf Start + Fächer.
  src/lib/stundenplan.ts: `useJetzt()` und `passendesFach()` für Schritt 4 nutzen. Stundenplan ist in der Sicherung.
- Nachtrag Schritt 3: Neues Design (s. o., alle Emojis entfernt, neues App-Symbol). WebUntis-Übernahme per
  Kalenderdatei (.ics, src/lib/webuntis.ts) inkl. Auswahl, für welche Fächer die App genutzt wird (Fach.nutzen,
  `wirdGenutzt()`): nicht genutzte Fächer in späteren Schritten NICHT anbieten (Mitschrift, Karten, Klausuren).
  Direkte WebUntis-Anmeldung geht im Browser nicht (CORS) → evtl. in der Android-App (Schritt 9).
  Import nur mit Beispieldatei getestet, nicht mit echter WebUntis-Datei. Schule des Nutzers: gym-lindlar
  (WebUntis). Export im Menü nicht gefunden → Anleitung nennt Profil → Freigaben → iCal. Klappt das nicht:
  in Schritt 9 direkte WebUntis-Anmeldung in der Android-App (natives HTTP, Zugangsdaten nur auf dem Gerät).
- Schritt 4 fertig: Mitschrift (Seite Notizen = Liste mit Fach-Filter + Suche, src/pages/Mitschrift.tsx unter #/notizen/:id,
  speichert beim Tippen, Lesen-Ansicht mit Markdown/KaTeX). "Neue Mitschrift" (src/components/NeueMitschrift.tsx, auch auf Start)
  schlägt per `passendesFach()` das aktuelle Fach vor. Spracheingabe src/lib/sprache.ts (Web Speech API, de-DE, nur manuell,
  rote Anzeige, kein Ton gespeichert, Befehle "neue Zeile"/"neuer Absatz"). Leere Mitschriften werden beim Öffnen der Liste gelöscht.
  Offen: Spracheingabe nur simuliert getestet; iPad-Homescreen-App kann sie blockieren (Hinweis + Tastatur-Mikrofon als Alternative).
- Schritt 5 fertig: Seite Fragen (src/pages/Fragen.tsx, #/fragen): Screenshot/Foto wählen, aus Zwischenablage, Einfügen oder
  Hineinziehen; Fach nach Stundenplan; Modus Erklären/Tutor (Hinweise statt Lösung, "Lösung zeigen"), Schnell-Antworten, Nachfragen,
  Spracheingabe, "Als Mitschrift speichern". Gespräch in sessionStorage (src/lib/gespraech.ts, inkl. KI-Anweisungen). Schnell-Knopf
  unten rechts auf allen Seiten (src/components/SchnellKnopf.tsx) + Karte auf Start; Android-Verknüpfungen im Manifest (langes Drücken).
  Offen: nur mit simulierter KI getestet; Bild geht bei jeder Nachfrage mit (kostet Limit).
- Schritt 6 fertig: Seite Termine (#/termine: Hausaufgabe/Klausur/Sonstiges, Fach nach Stundenplan, Datum "Nächste Stunde"
  per `naechsteStunde()` in src/lib/termine.ts, abhaken, ändern) + Karte "Als Nächstes" auf Start. Zusammenfassung per KI
  (src/lib/zusammenfassung.ts, src/components/Zusammenfassung.tsx) in jeder Mitschrift und als Lernzettel pro Fach (Notizen,
  Fach-Filter). Globale Suche (#/suche?q=…) über Mitschriften, Termine, Lernkarten, Fächer. Menü hat 8 Punkte (schmal: Kurznamen).
  Persönlicher Stundenplan + Zeitraster der Schule (1. Std. 07:35) in src/lib/meinPlan.ts, wird beim ersten Start einmal eingefügt
  (Merker `meinPlanEingefuegt`), "Fächer → Mein Stundenplan" stellt ihn wieder her. Offen: KI nur simuliert getestet.
- Schritt 7 fertig: Lernkarten (#/lernen, src/lib/lernkarten.ts: SM-2 mit Nochmal/Schwer/Gut/Leicht, neue Felder in Karte ohne DB-Version),
  Abfrage (src/components/KartenAbfrage.tsx, Markdown/KaTeX), Karten anlegen/ändern, KI-Karten aus Mitschrift (#/lernen?notiz=ID, Knopf in
  jeder Mitschrift), Hinweis "Heute dran" auf Start. KI-Einrichtung vereinfacht: nur Schlüssel einfügen → Anbieter wird am Anfang erkannt
  (AIza/gsk_/sk-or-/32 Zeichen = Mistral), Modelle per Modell-Liste automatisch gewählt (Feld `automatisch`), bei 404 wählt der Router selbst neu.
  Mistral geprüft: Gratis-Tarif "Experiment" existiert, CORS erlaubt → bleibt. Alte OpenRouter-Gratis-Modelle gab es nicht mehr (jetzt automatisch).
- Schritt 8 fertig: Klausurplaner (#/klausuren, #/klausuren/:id, src/lib/klausuren.ts). Klausur = Termin art 'klausur' mit neuen Feldern
  themen + lernplan (ohne DB-Version). Lernplan einfach (Themen erarbeiten → üben → Gesamtwiederholung) oder per KI (JSON), abhaken,
  eigene Schritte, Themen aus Mitschrift-Titeln, Karte "Klausuren" auf Start (src/components/LernplanHeute.tsx), Links ?fach= zu Lernen/Notizen.
  Dazu: Modelle in den KI-Einstellungen per Auswahlliste (live vom Anbieter, "Automatisch" empfohlen). Spracheingabe kann jetzt Groq Whisper
  (Aufnahme in Stücken an Sprechpausen, Einstellung "Spracheingabe"), Browser-Erkennung übernimmt beim Stoppen auch nicht fertigen Text.
  Offen: Whisper nur mit Test-Mikrofon + simulierter Antwort getestet.
- Nachtrag 8: Berechtigungen (src/lib/berechtigungen.ts, src/components/Berechtigungen.tsx): Mikrofon, dauerhafter Speicher, Zwischenablage;
  Karte "Einrichtung" auf Start beim ersten Start (Merker `berechtigungenGefragt`) + Abschnitt in Einstellungen, Hilfe bei "abgelehnt".
  Nur kostenlose Modelle (Einstellung `kiNurKostenlos`, Standard an; ModellInfo.kostenlos: Gemini nur Flash/Gemma, Mistral ohne Large/Medium,
  OpenRouter :free/Preis 0, Groq alle). "Automatisch" nimmt immer ein kostenloses. Abschaltbar in den KI-Einstellungen (mit Warnung).
- Schritt 9 fertig (ohne Test auf echtem Gerät): Capacitor 9 (android/, `npm run build:android`, Node 24 nötig), APK per
  .github/workflows/android.yml als Release `android-app` (Link in Einstellungen). Eigene Java-Plugins in android/app/src/main/java/de/schulassistent/app:
  Teilen (Text + Audio im Teilen-Menü → src/lib/teilen.ts: Whisper → Mitschrift → Fach → Termine), Untis (WebUntis JSON-RPC + Hausaufgaben/Klausuren-API,
  Passwort per Android-Keystore, WorkManager 30/60/180 Min., Benachrichtigung; Daten als Datei → src/lib/untis.ts übernimmt in DB, Tabelle `planStunden`, DB-Version 4).
  Gemeinsam (Web + App): src/lib/fachZuordnung.ts (Plan → sonst KI), src/lib/extraktion.ts (Termine aus Mitschrift, automatisch beim Verlassen, `istDuplikat`),
  AutoEintraege (Termin.pruefen) auf Start/Termine/Mitschrift, `naechsteStunden()` beachtet Ausfälle. Android-Spracherkennung per Plugin.
  Offen: WebUntis-Abgleich und Teilen nur kompiliert, nicht gegen echtes WebUntis/Gerät getestet (WebUntis-Antworten nach Doku/Bibliotheken angenommen).
  Signatur-Schlüssel als GitHub-Geheimnis KEYSTORE_BASE64/KEYSTORE_PASSWORT noch nicht hinterlegt → bis dahin Updates nur nach Deinstallieren.
- Offen: A/B-Wochen werden noch nicht unterstützt. Mit echten Schlüsseln noch nicht geprüft (nur simuliert). JS-Bündel ist groß (~250 kB gzip) → später aufteilen.
