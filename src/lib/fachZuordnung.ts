import { db, wirdGenutzt, type Fach } from '../db/db'
import { frageKI, kuerzeText } from './ki/router'
import { berechneJetzt, inMinuten, ladeRaster } from './stundenplan'
import { alsISO } from './termine'

// Automatische Fach-Zuordnung von Mitschriften (Web-App und Android-App):
// 1. Über den Stundenplan: Welches Fach war zum Zeitpunkt der Aufnahme/des Teilens dran?
//    (In der Android-App zuerst der echte Plan aus WebUntis mit Vertretungen, sonst der Wochenplan.)
// 2. Ist das nicht eindeutig oder gibt es keinen Plan: die KI liest den Inhalt und wählt ein Fach.

export interface Zuordnung {
  fach?: Fach
  grund: 'stundenplan' | 'ki' | 'keins'
  text: string // kurze Erklärung für den Nutzer
}

const PUFFER = 15 // Minuten vor Beginn / nach Ende, die noch zur Stunde zählen

// Kandidaten laut Stundenplan. Mehrere verschiedene = nicht eindeutig.
export async function faecherNachZeit(zeit: Date): Promise<{ faecher: Fach[]; laufend: boolean }> {
  const alle = await db.faecher.toArray()
  const genutzt = new Map(alle.filter(wirdGenutzt).map((f) => [f.id!, f]))
  const minuten = zeit.getHours() * 60 + zeit.getMinutes()
  const datum = alsISO(zeit)

  // a) Echter Plan aus WebUntis für diesen Tag?
  const plan = (await db.planStunden.where('datum').equals(datum).toArray()).filter((p) => p.art !== 'entfall')
  const tagImPlan = (await db.planStunden.where('datum').equals(datum).count()) > 0
  let stunden: { fachId?: number; beginn: number; ende: number }[]
  if (tagImPlan) {
    stunden = plan.map((p) => ({ fachId: p.fachId, beginn: inMinuten(p.beginn), ende: inMinuten(p.ende) }))
  } else {
    // b) Normaler Wochenplan
    const info = berechneJetzt(zeit, await ladeRaster(), await db.stunden.toArray(), alle)
    stunden = info.heute.map((e) => ({ fachId: e.fach.id, beginn: inMinuten(e.zeit.beginn), ende: inMinuten(e.zeit.ende) }))
  }

  const laufende = stunden.filter((s) => s.beginn <= minuten && minuten < s.ende)
  const nahe = stunden.filter((s) => s.beginn - PUFFER <= minuten && minuten < s.ende + PUFFER)
  const auswahl = laufende.length ? laufende : nahe
  const ids = [...new Set(auswahl.map((s) => s.fachId).filter((id): id is number => id !== undefined && genutzt.has(id)))]
  return { faecher: ids.map((id) => genutzt.get(id)!), laufend: laufende.length > 0 }
}

// Die KI wählt anhand des Inhalts eines der Fächer aus (oder keins)
export async function fachNachInhalt(text: string, auswahl?: Fach[]): Promise<Fach | undefined> {
  const faecher = auswahl?.length ? auswahl : (await db.faecher.toArray()).filter(wirdGenutzt)
  if (faecher.length === 0 || text.trim().length < 20) return undefined
  if (faecher.length === 1 && auswahl?.length) return faecher[0]
  const ergebnis = await frageKI({
    system:
      'Du ordnest Mitschriften aus dem Unterricht der gymnasialen Oberstufe einem Schulfach zu. ' +
      'Antworte NUR mit dem Namen genau eines Fachs aus der Liste, ohne weiteren Text. ' +
      'Passt keines oder ist es nicht erkennbar, antworte nur mit: unklar',
    nachrichten: [
      {
        rolle: 'user',
        text: `Fächer: ${faecher.map((f) => f.name).join(', ')}\n\nMitschrift:\n${kuerzeText(text, 3000)}`,
      },
    ],
  })
  const antwort = ergebnis.text.trim().toLowerCase().replace(/[."'*]/g, '')
  return (
    faecher.find((f) => antwort === f.name.toLowerCase()) ??
    faecher.find((f) => antwort.includes(f.name.toLowerCase())) ??
    faecher.find((f) => f.kuerzel && antwort === f.kuerzel.toLowerCase())
  )
}

const uhr = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// Beides zusammen: erst Stundenplan, dann (falls nötig) KI
export async function fachZuordnen(zeit: Date, text: string): Promise<Zuordnung> {
  const { faecher } = await faecherNachZeit(zeit)
  if (faecher.length === 1) {
    return { fach: faecher[0], grund: 'stundenplan', text: `nach dem Stundenplan (${uhr(zeit)} Uhr: ${faecher[0].name})` }
  }
  try {
    // Mehrere Fächer in Frage (z. B. in der Pause zwischen zwei Stunden) → KI wählt eins davon
    const fach = await fachNachInhalt(text, faecher)
    if (fach) {
      return {
        fach,
        grund: 'ki',
        text: faecher.length > 1 ? `vom Inhalt her (zur Uhrzeit passten ${faecher.map((f) => f.name).join(' und ')})` : 'vom Inhalt her (KI, laut Stundenplan war kein Unterricht)',
      }
    }
  } catch (f) {
    return { grund: 'keins', text: 'nicht erkannt – die KI war nicht erreichbar: ' + (f as Error).message.split('\n')[0] }
  }
  return { grund: 'keins', text: 'nicht erkannt – bitte selbst wählen' }
}
