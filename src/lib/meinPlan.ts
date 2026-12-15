import { db, type Fach } from '../db/db'
import { FACH_FARBEN } from './farben'
import { speichereRaster, STANDARD_RASTER } from './stundenplan'

// Der persönliche Stundenplan (aus dem WebUntis-Screenshot übernommen, Stand Januar).
// Nur der feste Plan: Vertretungen und Ausfälle (farbige Kästen) sind nicht enthalten.
// Beim ersten Start wird er automatisch eingefügt, später auf Wunsch über "Fächer".

interface PlanFach {
  kuerzel: string
  name: string
  kurs: 'GK' | 'LK'
  nutzen: boolean // Sport braucht keine Mitschriften → anfangs aus
}

// Wird auch beim WebUntis-Abgleich benutzt, um Kürzel wie "PH" einem Fach zuzuordnen
export const FAECHER: PlanFach[] = [
  { kuerzel: 'D', name: 'Deutsch', kurs: 'GK', nutzen: true },
  { kuerzel: 'E', name: 'Englisch', kurs: 'LK', nutzen: true },
  { kuerzel: 'I', name: 'Italienisch', kurs: 'GK', nutzen: true },
  { kuerzel: 'IF', name: 'Informatik', kurs: 'GK', nutzen: true },
  { kuerzel: 'LI', name: 'Literatur', kurs: 'GK', nutzen: true },
  { kuerzel: 'M', name: 'Mathematik', kurs: 'GK', nutzen: true },
  { kuerzel: 'PH', name: 'Physik', kurs: 'GK', nutzen: true },
  { kuerzel: 'PL', name: 'Philosophie', kurs: 'GK', nutzen: true },
  { kuerzel: 'SP', name: 'Sport', kurs: 'GK', nutzen: false },
  { kuerzel: 'SW', name: 'Sozialwissenschaften', kurs: 'LK', nutzen: true },
]

// [Tag (1 = Mo), Stunde, Fach-Kürzel, Raum]
const PLAN: [number, number, string, string][] = [
  // Montag
  [1, 3, 'E', 'D202'], [1, 4, 'E', 'D202'],
  [1, 5, 'D', 'D201'], [1, 6, 'D', 'D201'],
  [1, 7, 'SW', 'D202'],
  [1, 8, 'SP', 'TH2'],
  // Dienstag
  [2, 1, 'PL', 'D203'], [2, 2, 'PL', 'D203'],
  [2, 3, 'IF', 'B101'], [2, 4, 'IF', 'B101'],
  [2, 5, 'SW', 'D202'], [2, 6, 'SW', 'D202'],
  // Mittwoch
  [3, 2, 'I', 'D201'],
  [3, 3, 'SW', 'D202'], [3, 4, 'SW', 'D202'],
  [3, 5, 'M', 'D203'], [3, 6, 'M', 'D203'],
  [3, 7, 'E', 'D202'],
  [3, 8, 'LI', 'D004'], [3, 9, 'LI', 'D004'], [3, 10, 'LI', 'D004'],
  // Donnerstag
  [4, 1, 'I', 'D201'], [4, 2, 'I', 'D201'],
  [4, 5, 'PH', 'A207'], [4, 6, 'PH', 'A207'],
  [4, 7, 'IF', 'B101'],
  [4, 8, 'SP', 'TH2'], [4, 9, 'SP', 'TH2'],
  // Freitag
  [5, 1, 'M', 'D203'],
  [5, 2, 'PL', 'D203'],
  [5, 3, 'PH', 'A207'],
  [5, 4, 'I', 'D201'],
  [5, 5, 'E', 'D202'], [5, 6, 'E', 'D202'],
  [5, 7, 'D', 'D201'],
]

const MERKER = 'meinPlanEingefuegt'

// Fügt Fächer, Stundenplan und Zeitraster ein.
// Vorhandene Fächer mit gleichem Namen werden weiterbenutzt (Mitschriften bleiben also zugeordnet),
// der bisherige Stundenplan wird ersetzt.
export async function meinenPlanEinfuegen(): Promise<void> {
  await db.transaction('rw', [db.faecher, db.stunden, db.einstellungen], async () => {
    const vorhanden = await db.faecher.toArray()
    const idNachKuerzel = new Map<string, number>()

    for (const [i, pf] of FAECHER.entries()) {
      const alt = vorhanden.find((f) => f.name.trim().toLowerCase() === pf.name.toLowerCase())
      if (alt?.id !== undefined) {
        await db.faecher.update(alt.id, { kurs: pf.kurs, kuerzel: alt.kuerzel ?? pf.kuerzel })
        idNachKuerzel.set(pf.kuerzel, alt.id)
      } else {
        const neu: Fach = { name: pf.name, kurs: pf.kurs, farbe: FACH_FARBEN[i % FACH_FARBEN.length], nutzen: pf.nutzen, kuerzel: pf.kuerzel }
        idNachKuerzel.set(pf.kuerzel, (await db.faecher.add(neu)) as number)
      }
    }

    await db.stunden.clear()
    await db.stunden.bulkAdd(
      PLAN.map(([tag, stunde, kuerzel, raum]) => ({ tag, stunde, fachId: idNachKuerzel.get(kuerzel)!, raum })),
    )
    await speichereRaster(STANDARD_RASTER)
    await db.einstellungen.put({ schluessel: MERKER, wert: true })
  })
}

// Beim App-Start: einmalig einfügen (danach nie wieder automatisch, auch wenn du ihn änderst).
// Vorhandene Fächer und Mitschriften bleiben erhalten, nur der Stundenplan und die Uhrzeiten werden ersetzt.
export async function meinenPlanBeimStartEinfuegen(): Promise<boolean> {
  if (await db.einstellungen.get(MERKER)) return false
  await meinenPlanEinfuegen()
  return true
}
