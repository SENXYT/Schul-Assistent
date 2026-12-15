import { db, wirdGenutzt, type Fach, type Notiz, type Termin } from '../db/db'
import { frageKI, kuerzeText } from './ki/router'
import { fachNachInhalt } from './fachZuordnung'
import { alsISO, ausISO, istDuplikat, naechsteStunden } from './termine'

// Hausaufgaben, Klausuren und Termine aus einer Mitschrift erkennen und automatisch eintragen
// (Web-App und Android-App). Relative Angaben ("bis nächsten Dienstag", "nächste Stunde")
// werden in echte Daten umgerechnet – bezogen auf das Datum der Mitschrift.
// In der Android-App kennt die App durch den WebUntis-Abgleich auch Ausfälle.

export interface Erkannt {
  art: Termin['art']
  titel: string
  datum: string
  fachId?: number
  notiz?: string
}

export interface ErkennungsErgebnis {
  eingetragen: number[] // ids der neuen Termine
  doppelt: number // schon vorhanden (nicht noch einmal eingetragen)
}

// Fingerabdruck eines Textes (einfach, reicht um Änderungen zu bemerken)
export function textFingerabdruck(text: string): string {
  let h = 0
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0
  return `${text.length}-${h}`
}

const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']

// Was die KI über Datum und Stundenplan wissen muss
async function kontext(ab: Date, faecher: Fach[]): Promise<string> {
  const stunden = await db.stunden.toArray()
  const plan = await db.planStunden.toArray()
  const zeilen = faecher.map((f) => {
    const termine = naechsteStunden(f.id!, stunden, 3, ab, plan).map((d) => `${WOCHENTAGE[ausISO(d).getDay()].slice(0, 2)} ${d}`)
    return `- ${f.name}: ${termine.length ? termine.join(', ') : 'unbekannt'}`
  })
  // Die nächsten 14 Tage mit Wochentag, damit "nächsten Dienstag" sicher umgerechnet wird
  const kalender: string[] = []
  for (let i = 0; i <= 14; i++) {
    const d = new Date(ab.getFullYear(), ab.getMonth(), ab.getDate() + i)
    kalender.push(`${WOCHENTAGE[d.getDay()]} ${alsISO(d)}`)
  }
  return `Kalender ab dem Tag der Mitschrift: ${kalender.join(', ')}\n\nNächste Unterrichtsstunden je Fach (nach dem Tag der Mitschrift):\n${zeilen.join('\n')}`
}

// Die KI-Antwort lesen und prüfen
function leseAntwort(text: string, faecher: Fach[], notizFach: Fach | undefined, ab: Date, stunden: Parameters<typeof naechsteStunden>[1], plan: Parameters<typeof naechsteStunden>[4]): Erkannt[] {
  const start = text.indexOf('[')
  const ende = text.lastIndexOf(']')
  if (start < 0 || ende < start) return []
  let daten: any
  try {
    daten = JSON.parse(text.slice(start, ende + 1))
  } catch {
    throw new Error('Die Antwort der KI war nicht lesbar. Bitte noch einmal versuchen.')
  }
  if (!Array.isArray(daten)) return []
  const abISO = alsISO(ab)
  const ergebnis: Erkannt[] = []
  for (const e of daten) {
    const titel = String(e?.titel ?? '').trim()
    if (!titel) continue
    const artRoh = String(e?.art ?? '').toLowerCase()
    const art: Termin['art'] = /klausur|test|prüfung|klassenarbeit/.test(artRoh) ? 'klausur' : /hausaufgabe|abgabe/.test(artRoh) ? 'hausaufgabe' : 'sonstiges'
    const fachName = String(e?.fach ?? '').trim().toLowerCase()
    const fach = faecher.find((f) => f.name.toLowerCase() === fachName) ?? (fachName ? faecher.find((f) => fachName.includes(f.name.toLowerCase())) : undefined) ?? notizFach
    let datum = String(e?.datum ?? '').trim()
    // "Nächste Stunde" selbst ausrechnen (zuverlässiger als die KI)
    if ((!/^\d{4}-\d{2}-\d{2}$/.test(datum) || /naechste|nächste/i.test(datum)) && fach?.id !== undefined && art === 'hausaufgabe') {
      datum = naechsteStunden(fach.id, stunden, 1, ab, plan)[0] ?? ''
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || datum < abISO) continue // ohne gültiges Datum nicht eintragen
    const zusatz = String(e?.details ?? '').trim()
    ergebnis.push({
      art,
      titel: (/abgabe/.test(artRoh) && !/abgabe/i.test(titel) ? 'Abgabe: ' : '') + titel.slice(0, 120),
      datum,
      fachId: fach?.id,
      notiz: zusatz ? zusatz.slice(0, 400) : undefined,
    })
  }
  return ergebnis
}

// Termine in einem Text erkennen (ohne einzutragen)
export async function erkenneTermine(notiz: Notiz): Promise<Erkannt[]> {
  const faecher = (await db.faecher.toArray()).filter(wirdGenutzt)
  const notizFach = (await db.faecher.get(notiz.fachId)) ?? undefined
  const ab = ausISO(notiz.datum)
  const ergebnis = await frageKI({
    system:
      'Du liest Mitschriften aus dem Unterricht der gymnasialen Oberstufe (NRW) und findest darin alles, was sich die Schülerin ' +
      'oder der Schüler vormerken muss: Hausaufgaben, Klausuren/Tests, Abgabetermine (Referate, Facharbeiten, Präsentationen) ' +
      'und sonstige Termine (Ausflüge, Elternsprechtag …). ' +
      'Antworte NUR mit einem JSON-Array, ohne weiteren Text. Jedes Element: ' +
      '{"art":"hausaufgabe|klausur|abgabe|termin","titel":"kurz, was zu tun ist (höchstens 10 Wörter)","datum":"JJJJ-MM-TT",' +
      '"fach":"Fachname aus der Liste oder leer","details":"z. B. Buchseite und Aufgaben, sonst leer"}. ' +
      'Rechne relative Angaben ("bis morgen", "bis nächsten Dienstag", "in zwei Wochen") mit dem Kalender in ein Datum um. ' +
      'Bei "bis zur nächsten Stunde" oder ohne Datum bei einer Hausaufgabe: nimm die nächste Unterrichtsstunde des Fachs aus der Liste. ' +
      'Unterricht, der nur besprochen wurde, ist KEINE Aufgabe. Erfinde nichts. Gibt es nichts, antworte mit []. Keine Emojis.',
    nachrichten: [
      {
        rolle: 'user',
        text:
          `Die Mitschrift ist vom ${WOCHENTAGE[ab.getDay()]}, ${notiz.datum}, Fach: ${notizFach?.name ?? 'unbekannt'}.\n\n` +
          `${await kontext(ab, faecher)}\n\nFächer: ${faecher.map((f) => f.name).join(', ')}\n\n` +
          `Mitschrift:\n${notiz.titel ? notiz.titel + '\n' : ''}${kuerzeText(notiz.text, 8000)}`,
      },
    ],
  })
  return leseAntwort(ergebnis.text, faecher, notizFach, ab, await db.stunden.toArray(), await db.planStunden.toArray())
}

// Erkennen und eintragen (ohne Doppelte). Merkt sich, für welchen Text schon erkannt wurde.
export async function termineAusNotizEintragen(notiz: Notiz): Promise<ErkennungsErgebnis> {
  const erkannt = await erkenneTermine(notiz)
  const ergebnis: ErkennungsErgebnis = { eingetragen: [], doppelt: 0 }
  await db.transaction('rw', [db.termine, db.notizen], async () => {
    const termine = await db.termine.toArray()
    for (const e of erkannt) {
      if (termine.some((t) => istDuplikat(e, t))) {
        ergebnis.doppelt++
        continue
      }
      const termin: Termin = { ...e, erledigt: false, erstelltAm: Date.now(), quelle: 'mitschrift', notizId: notiz.id, pruefen: true }
      termin.id = (await db.termine.add(termin)) as number
      termine.push(termin)
      ergebnis.eingetragen.push(termin.id)
    }
    await db.notizen.update(notiz.id!, { erkanntFuer: textFingerabdruck(notiz.text) })
  })
  return ergebnis
}

// Lohnt sich eine (erneute) automatische Erkennung für diese Mitschrift?
export function erkennungNoetig(notiz: Notiz): boolean {
  return notiz.text.trim().length >= 30 && notiz.erkanntFuer !== textFingerabdruck(notiz.text)
}

export const EINSTELLUNG_AUTO_ERKENNEN = 'autoTermineErkennen'

// Im Hintergrund erkennen, wenn eingeschaltet, online und nötig. Fehler werden still ignoriert
// (z. B. kein KI-Schlüssel) – über den Knopf in der Mitschrift kann man es jederzeit von Hand starten.
export async function automatischErkennen(notizId: number): Promise<void> {
  if (!navigator.onLine) return
  if ((await db.einstellungen.get(EINSTELLUNG_AUTO_ERKENNEN))?.wert === false) return
  const notiz = await db.notizen.get(notizId)
  if (!notiz || !erkennungNoetig(notiz)) return
  try {
    await termineAusNotizEintragen(notiz)
  } catch (f) {
    console.warn('Automatische Termin-Erkennung:', (f as Error).message)
  }
}

// Nach dem Schreiben einer Mitschrift (beim Verlassen der Seite), im Hintergrund:
// 1. Noch ohne Fach? → Fach nach dem Inhalt bestimmen (KI).  2. Termine erkennen.
export async function mitschriftNachbearbeiten(notizId: number): Promise<void> {
  if (!navigator.onLine) return
  const notiz = await db.notizen.get(notizId)
  if (!notiz) return
  if (notiz.fachId === 0 && notiz.text.trim().length >= 30) {
    try {
      const fach = await fachNachInhalt(`${notiz.titel}\n${notiz.text}`)
      if (fach?.id !== undefined) await db.notizen.update(notizId, { fachId: fach.id })
    } catch (f) {
      console.warn('Fach-Erkennung:', (f as Error).message)
    }
  }
  await automatischErkennen(notizId)
}
