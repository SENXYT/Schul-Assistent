import type { LernSchritt, Notiz, Termin } from '../db/db'
import { frageKI, kuerzeText } from './ki/router'
import { datumSchoen, heuteISO, notizTitel } from './notizen'
import { alsISO, tageBis } from './termine'

// Klausurplaner: Themen einer Klausur und ein Lernplan bis zum Klausurtag.
// Eine Klausur ist ein Termin mit art = "klausur" (steht also auch in den Terminen).

// Themen-Text (eins pro Zeile) → Liste ohne leere Zeilen und Aufzählungszeichen
export function themenListe(themen?: string): string[] {
  return (themen ?? '')
    .split('\n')
    .map((t) => t.replace(/^\s*[-*•\d.)]+\s*/, '').trim())
    .filter(Boolean)
}

// Alle Tage von heute bis einen Tag vor der Klausur (ISO-Daten)
export function lernTage(klausurDatum: string, heute = new Date()): string[] {
  const n = tageBis(klausurDatum, heute)
  const tage: string[] = []
  for (let i = 0; i < n; i++) {
    tage.push(alsISO(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i)))
  }
  return tage
}

// Einfacher Lernplan ohne KI:
// Jedes Thema zuerst erarbeiten, später üben; am letzten Tag alles wiederholen.
export function einfacherLernplan(themen: string[], klausurDatum: string): LernSchritt[] {
  const tage = lernTage(klausurDatum)
  if (tage.length === 0) return []
  const liste = themen.length ? themen : ['Stoff der Klausur']
  const letzter = tage[tage.length - 1]
  const schritt = (datum: string, text: string): LernSchritt => ({ datum, text, erledigt: false })

  // Nur ein Tag Zeit: alles an einem Tag
  if (tage.length === 1) {
    return [...liste.map((t) => schritt(letzter, `Wiederholen: ${t}`)), schritt(letzter, 'Lernkarten des Fachs durchgehen')]
  }

  const aufgaben = [...liste.map((t) => `Erarbeiten: ${t}`), ...liste.map((t) => `Üben (Aufgaben lösen): ${t}`)]
  const verfuegbar = tage.slice(0, -1) // letzter Tag ist für die Gesamtwiederholung reserviert
  const plan = aufgaben.map((text, i) => schritt(verfuegbar[Math.floor((i * verfuegbar.length) / aufgaben.length)], text))
  plan.push(schritt(letzter, 'Gesamtwiederholung: Lernzettel und Lernkarten, offene Fragen klären'))
  return plan
}

// Lernplan von der KI: berücksichtigt die Themen und die Mitschriften des Fachs
export async function kiLernplan(
  klausur: Termin,
  fachName: string,
  notizen: Notiz[],
): Promise<LernSchritt[]> {
  const tage = lernTage(klausur.datum)
  if (tage.length === 0) throw new Error('Die Klausur ist heute oder schon vorbei – kein Lernplan mehr möglich.')
  const themen = themenListe(klausur.themen)
  // Nur Titel + Anfang der neuesten Mitschriften mitschicken (spart Limit)
  const mitschriften = [...notizen]
    .sort((a, b) => b.datum.localeCompare(a.datum))
    .slice(0, 12)
    .map((n) => `- ${notizTitel(n)} (${datumSchoen(n.datum)}): ${kuerzeText(n.text.replace(/\s+/g, ' '), 300)}`)

  const ergebnis = await frageKI({
    system:
      'Du hilfst einer Schülerin oder einem Schüler der gymnasialen Oberstufe in NRW, sich auf eine Klausur vorzubereiten. ' +
      'Antworte NUR mit einem JSON-Array, ohne weiteren Text. Jedes Element: {"datum":"JJJJ-MM-TT","aufgabe":"..."}. ' +
      'Aufgaben kurz und konkret (höchstens 15 Wörter), auf Deutsch, keine Emojis. ' +
      'Pro Tag 1 bis 3 Aufgaben (höchstens etwa 45 Minuten zusammen). Zuerst verstehen, dann üben, am Ende wiederholen. ' +
      'Nutze die Lernmethoden: Lernzettel schreiben, Aufgaben lösen, Lernkarten wiederholen, sich selbst erklären. ' +
      'Der letzte Tag ist für eine lockere Gesamtwiederholung.',
    nachrichten: [
      {
        rolle: 'user',
        text:
          `Fach: ${fachName}\nKlausur am: ${datumSchoen(klausur.datum)}\nThema: ${klausur.titel}\n` +
          `Themen:\n${themen.length ? themen.map((t) => '- ' + t).join('\n') : '(nicht angegeben – leite sie aus den Mitschriften ab)'}\n\n` +
          `Erlaubte Tage (nur diese Daten benutzen): ${tage.join(', ')}\n\n` +
          (mitschriften.length ? `Letzte Mitschriften:\n${mitschriften.join('\n')}` : 'Keine Mitschriften vorhanden.'),
      },
    ],
  })
  return leseLernplan(ergebnis.text, tage)
}

// Holt das JSON-Array aus der Antwort und prüft die Daten
function leseLernplan(text: string, tage: string[]): LernSchritt[] {
  const start = text.indexOf('[')
  const ende = text.lastIndexOf(']')
  let daten: any
  try {
    daten = JSON.parse(text.slice(start, ende + 1))
  } catch {
    throw new Error('Die Antwort der KI war nicht lesbar. Bitte noch einmal versuchen.')
  }
  if (!Array.isArray(daten)) throw new Error('Die KI hat keinen Lernplan geliefert.')
  const erlaubt = new Set(tage)
  const plan = daten
    .map((s: any) => ({
      datum: String(s?.datum ?? ''),
      text: String(s?.aufgabe ?? s?.text ?? '').trim(),
      erledigt: false,
    }))
    // Tage außerhalb des Zeitraums auf den nächsten erlaubten Tag schieben
    .map((s) => (erlaubt.has(s.datum) ? s : { ...s, datum: tage.find((t) => t >= s.datum) ?? tage[tage.length - 1] }))
    .filter((s) => s.text)
    .sort((a, b) => a.datum.localeCompare(b.datum))
  if (plan.length === 0) throw new Error('Die KI hat einen leeren Lernplan geliefert. Bitte noch einmal versuchen.')
  return plan
}

// Fortschritt "3 von 10"
export function fortschritt(plan?: LernSchritt[]): { fertig: number; gesamt: number } {
  const p = plan ?? []
  return { fertig: p.filter((s) => s.erledigt).length, gesamt: p.length }
}

// Was ist heute dran? (auch Liegengebliebenes von früheren Tagen)
export function heuteDran(plan?: LernSchritt[]): { schritt: LernSchritt; index: number }[] {
  const heute = heuteISO()
  return (plan ?? []).map((schritt, index) => ({ schritt, index })).filter(({ schritt }) => !schritt.erledigt && schritt.datum <= heute)
}

// Kommende Klausuren (heute oder später, nicht abgehakt), nächste zuerst
export function kommendeKlausuren(termine: Termin[]): Termin[] {
  return termine
    .filter((t) => t.art === 'klausur' && !t.erledigt && tageBis(t.datum) >= 0)
    .sort((a, b) => a.datum.localeCompare(b.datum))
}
