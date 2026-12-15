import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt, type Fach, type Stunde } from '../db/db'

// Helfer rund um den Stundenplan:
// - das Zeitraster (wann beginnt/endet welche Stunde)
// - herausfinden, welches Fach gerade dran ist

export interface Zeit {
  beginn: string // "07:35"
  ende: string // "08:20"
}

export const TAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag']
export const TAGE_KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr']

// Zeitraster des Gymnasiums Lindlar (45-Minuten-Stunden). In der App änderbar.
export const STANDARD_RASTER: Zeit[] = [
  { beginn: '07:35', ende: '08:20' },
  { beginn: '08:25', ende: '09:10' },
  { beginn: '09:25', ende: '10:10' },
  { beginn: '10:10', ende: '10:55' },
  { beginn: '11:15', ende: '12:00' },
  { beginn: '12:05', ende: '12:50' },
  { beginn: '13:05', ende: '13:50' },
  { beginn: '13:55', ende: '14:40' },
  { beginn: '14:40', ende: '15:25' },
  { beginn: '15:25', ende: '16:10' },
]

const RASTER_SCHLUESSEL = 'stundenRaster'

export async function ladeRaster(): Promise<Zeit[]> {
  const eintrag = await db.einstellungen.get(RASTER_SCHLUESSEL)
  return Array.isArray(eintrag?.wert) ? (eintrag.wert as Zeit[]) : STANDARD_RASTER
}

export async function speichereRaster(raster: Zeit[]): Promise<void> {
  await db.einstellungen.put({ schluessel: RASTER_SCHLUESSEL, wert: raster })
}

// "08:45" → 525 (Minuten seit Mitternacht)
export function inMinuten(uhrzeit: string): number {
  const [h, m] = uhrzeit.split(':').map(Number)
  return h * 60 + m
}

// Eine Stunde mit allem, was man zum Anzeigen braucht
export interface PlanEintrag {
  fach: Fach
  stunde: number
  raum?: string
  zeit: Zeit
}

export interface JetztInfo {
  status: 'wochenende' | 'unterricht' | 'pause' | 'vorher' | 'schluss'
  aktuell?: PlanEintrag // läuft gerade
  vorherige?: PlanEintrag // zuletzt beendet (heute)
  naechste?: PlanEintrag // kommt als Nächstes (heute)
  heute: PlanEintrag[] // alle Stunden von heute
}

// Herzstück: Was ist gerade dran? Reine Rechnung, ohne Datenbank → leicht zu prüfen.
export function berechneJetzt(jetzt: Date, raster: Zeit[], stunden: Stunde[], faecher: Fach[]): JetztInfo {
  const tag = jetzt.getDay() // 0 = Sonntag, 1 = Montag … 6 = Samstag
  if (tag < 1 || tag > 5) return { status: 'wochenende', heute: [] }

  const minuten = jetzt.getHours() * 60 + jetzt.getMinutes()
  const fachNachId = new Map(faecher.map((f) => [f.id, f]))

  // Alle Stunden von heute, sortiert, nur mit gültigem Fach und vorhandener Uhrzeit
  const heute: PlanEintrag[] = stunden
    .filter((s) => s.tag === tag && raster[s.stunde - 1] && fachNachId.has(s.fachId))
    .sort((a, b) => a.stunde - b.stunde)
    .map((s) => ({ fach: fachNachId.get(s.fachId)!, stunde: s.stunde, raum: s.raum, zeit: raster[s.stunde - 1] }))

  const aktuell = heute.find((e) => inMinuten(e.zeit.beginn) <= minuten && minuten < inMinuten(e.zeit.ende))
  const naechste = heute.find((e) => inMinuten(e.zeit.beginn) > minuten)
  const vorherige = [...heute].reverse().find((e) => inMinuten(e.zeit.ende) <= minuten)

  let status: JetztInfo['status']
  if (aktuell) status = 'unterricht'
  else if (!vorherige && naechste) status = 'vorher'
  else if (naechste) status = 'pause'
  else status = 'schluss'

  return { status, aktuell, vorherige, naechste, heute }
}

// Das Fach, das "jetzt" am besten passt – z. B. für eine neue Mitschrift (Schritt 4):
// laufende Stunde, sonst eine gerade beendete (bis 15 Min.), sonst eine bald beginnende (bis 15 Min.).
// Fächer, für die die App nicht genutzt wird, werden nie vorgeschlagen.
export function passendesFach(info: JetztInfo, jetzt: Date): Fach | undefined {
  const genutzt = (e?: PlanEintrag) => (e && wirdGenutzt(e.fach) ? e.fach : undefined)
  if (info.aktuell) return genutzt(info.aktuell)
  const minuten = jetzt.getHours() * 60 + jetzt.getMinutes()
  if (info.vorherige && minuten - inMinuten(info.vorherige.zeit.ende) <= 15) return genutzt(info.vorherige)
  if (info.naechste && inMinuten(info.naechste.zeit.beginn) - minuten <= 15) return genutzt(info.naechste)
  return undefined
}

// Die aktuelle Uhrzeit, die sich alle 30 Sekunden selbst erneuert
export function useUhrzeit(): Date {
  const [jetzt, setJetzt] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setJetzt(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return jetzt
}

// React-Hook: liefert immer die aktuelle Lage (aktualisiert sich bei Uhrzeit- und Datenänderung)
export function useJetzt(): { info?: JetztInfo; jetzt: Date } {
  const jetzt = useUhrzeit()
  const daten = useLiveQuery(async () => ({
    raster: await ladeRaster(),
    stunden: await db.stunden.toArray(),
    faecher: await db.faecher.toArray(),
  }))
  const info = daten ? berechneJetzt(jetzt, daten.raster, daten.stunden, daten.faecher) : undefined
  return { info, jetzt }
}
