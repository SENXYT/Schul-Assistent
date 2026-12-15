import Dexie, { type EntityTable } from 'dexie'

// Die Datenbank liegt nur auf deinem Gerät (IndexedDB im Browser).
// Hier wird festgelegt, welche "Tabellen" es gibt und was darin steht.

export interface Fach {
  id?: number
  name: string
  farbe: string // z. B. "#4f46e5"
  kurs: 'GK' | 'LK'
  // Für dieses Fach die App nutzen? Fehlt das Feld (ältere Daten), gilt: ja.
  // Nicht genutzte Fächer stehen nur im Stundenplan, werden aber sonst nirgends angeboten.
  nutzen?: boolean
  kuerzel?: string // Kürzel in WebUntis, z. B. "M" (seit Schritt 9, für den Abgleich)
}

// Hilfsfunktion: wird das Fach in der App genutzt?
export function wirdGenutzt(fach: Fach): boolean {
  return fach.nutzen !== false
}

export interface Notiz {
  id?: number
  fachId: number
  datum: string // ISO-Datum, z. B. "2026-12-15"
  titel: string
  text: string
  erstelltAm: number // Zeitstempel in Millisekunden
  // Seit Schritt 9:
  quelle?: 'geteilt-text' | 'geteilt-audio' // per Android-Teilen-Menü hereingekommen
  erkanntFuer?: string // Fingerabdruck des Textes, für den schon Termine erkannt wurden
}

export interface Karte {
  id?: number
  fachId: number
  vorderseite: string
  rueckseite: string
  faelligAm: number // wann die Karte wieder abgefragt wird
  // Seit Schritt 7 (Lernen nach SM-2). Fehlen die Felder, ist die Karte noch neu.
  wiederholungen?: number // wie oft hintereinander richtig gewusst
  intervall?: number // Abstand bis zur nächsten Abfrage in Tagen
  leichtigkeit?: number // "Leichtigkeits-Faktor", startet bei 2,5
  zuletztAm?: number // wann zuletzt gelernt
  erstelltAm?: number
  notizId?: number // aus welcher Mitschrift die Karte stammt (falls von der KI erstellt)
}

export interface Termin {
  id?: number
  fachId?: number
  art: 'hausaufgabe' | 'klausur' | 'sonstiges'
  titel: string
  datum: string // Fälligkeit, z. B. "2026-12-17"
  erledigt: boolean
  notiz?: string // Zusatz, z. B. "S. 54 Nr. 3a–c" (seit Schritt 6)
  erstelltAm?: number // seit Schritt 6
  // Nur bei Klausuren (seit Schritt 8, ohne neue DB-Version, weil nicht durchsucht wird):
  themen?: string // Themen der Klausur, eins pro Zeile
  lernplan?: LernSchritt[]
  // Seit Schritt 9 (automatisch eingetragene Einträge):
  quelle?: 'untis' | 'mitschrift' // woher der Eintrag kommt (fehlt = von Hand)
  untisId?: string // Nummer in WebUntis (verhindert doppelte Einträge)
  notizId?: number // aus welcher Mitschrift erkannt
  pruefen?: boolean // automatisch eingetragen und noch nicht angesehen → Hinweis auf Start
}

// Ein Schritt im Lernplan einer Klausur
export interface LernSchritt {
  datum: string // an welchem Tag
  text: string // was zu tun ist
  erledigt: boolean
}

// Eine Stunde im Stundenplan: an welchem Tag, in welcher Stunde, welches Fach.
// Die Uhrzeiten der Stunden stehen im Zeitraster (siehe src/lib/stundenplan.ts).
export interface Stunde {
  id?: number
  tag: number // 1 = Montag … 5 = Freitag
  stunde: number // 1 = 1. Stunde, 2 = 2. Stunde …
  fachId: number
  raum?: string
}

// Eine konkrete Stunde an einem bestimmten Tag – kommt aus dem WebUntis-Abgleich (nur Android-App).
// Enthält auch Ausfälle und Vertretungen. Wird bei jedem Abgleich komplett ersetzt.
export interface PlanStunde {
  id?: number
  datum: string // "2026-12-15"
  beginn: string // "07:35"
  ende: string
  fachId?: number // passendes Fach in der App (falls gefunden)
  fachText: string // so heißt das Fach in WebUntis
  raum: string
  art: 'normal' | 'entfall' | 'vertretung' | 'geaendert'
  info: string // Vertretungstext usw.
}

// Einfacher Speicher für Einstellungen: Schlüssel → Wert
export interface Einstellung {
  schluessel: string
  wert: unknown
}

// Zwischenspeicher für KI-Antworten (spart Anfragen). Kommt nicht in die Sicherung.
export interface KiCache {
  schluessel: string // Fingerabdruck der Frage
  antwort: string
  anbieter: string
  zeit: number
}

export const db = new Dexie('schul-assistent') as Dexie & {
  faecher: EntityTable<Fach, 'id'>
  notizen: EntityTable<Notiz, 'id'>
  karten: EntityTable<Karte, 'id'>
  termine: EntityTable<Termin, 'id'>
  einstellungen: EntityTable<Einstellung, 'schluessel'>
  kiCache: EntityTable<KiCache, 'schluessel'>
  stunden: EntityTable<Stunde, 'id'>
  planStunden: EntityTable<PlanStunde, 'id'>
}

// Version 1 des Datenbank-Aufbaus. "++id" = Nummer wird automatisch vergeben,
// die anderen Namen sind Felder, nach denen schnell gesucht werden kann.
db.version(1).stores({
  faecher: '++id, name',
  notizen: '++id, fachId, datum, erstelltAm',
  karten: '++id, fachId, faelligAm',
  termine: '++id, fachId, datum, art, erledigt',
  einstellungen: 'schluessel',
})

// Version 2: zusätzlich der KI-Antwort-Zwischenspeicher
db.version(2).stores({
  kiCache: 'schluessel, zeit',
})

// Version 3: Stundenplan. "[tag+stunde]" = schnelle Suche nach Tag und Stunde zusammen
db.version(3).stores({
  stunden: '++id, [tag+stunde], fachId',
})

// Version 4 (Schritt 9): konkrete Stunden aus WebUntis, Termine nach WebUntis-Nummer und Mitschrift findbar
db.version(4).stores({
  planStunden: '++id, datum, fachId',
  termine: '++id, fachId, datum, art, erledigt, untisId, notizId',
})
