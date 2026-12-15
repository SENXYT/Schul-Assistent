import Dexie, { type EntityTable } from 'dexie'

// Die Datenbank liegt nur auf deinem Gerät (IndexedDB im Browser).
// Hier wird festgelegt, welche "Tabellen" es gibt und was darin steht.

export interface Fach {
  id?: number
  name: string
  farbe: string // z. B. "#4f46e5"
  kurs: 'GK' | 'LK'
}

export interface Notiz {
  id?: number
  fachId: number
  datum: string // ISO-Datum, z. B. "2026-12-15"
  titel: string
  text: string
  erstelltAm: number // Zeitstempel in Millisekunden
}

export interface Karte {
  id?: number
  fachId: number
  vorderseite: string
  rueckseite: string
  faelligAm: number // wann die Karte wieder abgefragt wird
}

export interface Termin {
  id?: number
  fachId?: number
  art: 'hausaufgabe' | 'klausur' | 'sonstiges'
  titel: string
  datum: string
  erledigt: boolean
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
