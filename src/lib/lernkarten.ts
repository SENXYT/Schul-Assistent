import { db, type Karte, type Notiz } from '../db/db'
import { frageKI } from './ki/router'
import { notizTitel } from './notizen'

// Lernkarten nach dem SM-2-Verfahren (Karteikasten-Prinzip):
// Was du gut weißt, kommt erst nach immer längeren Abständen wieder dran.
// Was du nicht weißt, kommt sofort noch einmal.

export type Bewertung = 'nochmal' | 'schwer' | 'gut' | 'leicht'

// SM-2 bewertet von 0 bis 5. Unsere vier Knöpfe entsprechen diesen Werten:
const NOTE: Record<Bewertung, number> = { nochmal: 1, schwer: 3, gut: 4, leicht: 5 }

export const BEWERTUNG_TEXT: Record<Bewertung, string> = {
  nochmal: 'Nochmal',
  schwer: 'Schwer',
  gut: 'Gut',
  leicht: 'Leicht',
}

const TAG = 86400000

// Beginn des heutigen Tages (Mitternacht, Ortszeit)
function heuteMitternacht(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// Fällig = heute oder früher dran (Karten werden immer zum Tagesbeginn fällig)
export function istFaellig(k: Karte, jetzt = Date.now()): boolean {
  return k.faelligAm <= jetzt
}

export function faelligeKarten(karten: Karte[]): Karte[] {
  const jetzt = Date.now()
  // Älteste zuerst, neue Karten (nie gelernt) zum Schluss
  return karten
    .filter((k) => istFaellig(k, jetzt))
    .sort((a, b) => Number(!a.zuletztAm) - Number(!b.zuletztAm) || a.faelligAm - b.faelligAm)
}

// Rechnet aus, wie es mit der Karte nach einer Bewertung weitergeht (ohne zu speichern)
export function naechsterStand(k: Karte, bewertung: Bewertung): Partial<Karte> {
  const q = NOTE[bewertung]
  let wiederholungen = k.wiederholungen ?? 0
  let intervall = k.intervall ?? 0
  let leichtigkeit = k.leichtigkeit ?? 2.5

  if (q < 3) {
    // Nicht gewusst: von vorne anfangen, heute noch einmal
    wiederholungen = 0
    intervall = 0
  } else {
    if (wiederholungen === 0) intervall = 1
    else if (wiederholungen === 1) intervall = 6
    else intervall = Math.round(intervall * leichtigkeit)
    // Bei "Leicht" gleich etwas mehr Abstand, bei "Schwer" etwas weniger
    if (bewertung === 'leicht') intervall = Math.round(intervall * 1.3) + (wiederholungen === 0 ? 2 : 0)
    if (bewertung === 'schwer' && wiederholungen > 1) intervall = Math.max(1, Math.round(intervall * 0.8))
    wiederholungen += 1
  }
  // SM-2-Formel für den Leichtigkeits-Faktor, nie unter 1,3
  leichtigkeit = Math.max(1.3, leichtigkeit + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)))
  intervall = Math.min(intervall, 365)

  const faelligAm = intervall === 0 ? Date.now() : heuteMitternacht() + intervall * TAG
  return { wiederholungen, intervall, leichtigkeit: Math.round(leichtigkeit * 100) / 100, faelligAm, zuletztAm: Date.now() }
}

// Für die Knöpfe: "in 6 Tagen", "heute"
export function abstandText(k: Karte, bewertung: Bewertung): string {
  const i = naechsterStand(k, bewertung).intervall ?? 0
  if (i === 0) return 'gleich'
  if (i === 1) return 'morgen'
  if (i < 31) return `${i} Tage`
  if (i < 365) return `${Math.round(i / 30)} Mon.`
  return '1 Jahr'
}

export async function bewerten(k: Karte, bewertung: Bewertung): Promise<void> {
  await db.karten.update(k.id!, naechsterStand(k, bewertung))
}

// Wann kommt die Karte wieder dran? (für die Liste)
export function faelligText(k: Karte): string {
  if (!k.zuletztAm) return 'neu'
  const tage = Math.round((k.faelligAm - heuteMitternacht()) / TAG)
  if (tage <= 0) return 'fällig'
  if (tage === 1) return 'morgen'
  return `in ${tage} Tagen`
}

export async function neueKarte(fachId: number, vorderseite: string, rueckseite: string, notizId?: number): Promise<number> {
  return (await db.karten.add({
    fachId,
    vorderseite: vorderseite.trim(),
    rueckseite: rueckseite.trim(),
    faelligAm: Date.now(), // neue Karten sind sofort dran
    erstelltAm: Date.now(),
    notizId,
  })) as number
}

// ---------- Karten von der KI aus einer Mitschrift erstellen lassen ----------

export interface KartenVorschlag {
  vorderseite: string
  rueckseite: string
}

const SYSTEM =
  'Du erstellst Lernkarten (Karteikarten) für eine Schülerin oder einen Schüler der gymnasialen Oberstufe in NRW. ' +
  'Vorderseite: eine kurze, eindeutige Frage. Rückseite: eine knappe, richtige Antwort (höchstens 2–3 Sätze oder Stichpunkte). ' +
  'Formeln in LaTeX mit $…$. Keine Emojis. Halte dich an den Inhalt der Mitschrift und erfinde nichts dazu. ' +
  'Antworte NUR mit einem JSON-Array, ohne weiteren Text, im Format: ' +
  '[{"vorne": "Frage", "hinten": "Antwort"}]. Backslashes im JSON verdoppeln (z. B. \\\\frac).'

export async function kartenAusNotiz(notiz: Notiz, fachName: string, anzahl = 8): Promise<KartenVorschlag[]> {
  const ergebnis = await frageKI({
    system: SYSTEM,
    nachrichten: [
      {
        rolle: 'user',
        text:
          `Erstelle bis zu ${anzahl} Lernkarten zu den wichtigsten Inhalten dieser Mitschrift im Fach ${fachName}.\n\n` +
          `Titel: ${notizTitel(notiz)}\n\n${notiz.text}`,
      },
    ],
  })
  return leseKarten(ergebnis.text)
}

// Holt das JSON-Array aus der Antwort (manche KIs packen es in ```json … ``` ein)
export function leseKarten(text: string): KartenVorschlag[] {
  const start = text.indexOf('[')
  const ende = text.lastIndexOf(']')
  if (start < 0 || ende <= start) throw new Error('Die KI hat keine Karten im erwarteten Format geliefert. Bitte noch einmal versuchen.')
  let daten: any
  try {
    daten = JSON.parse(text.slice(start, ende + 1))
  } catch {
    // Häufiger Fehler: einfache Backslashes in LaTeX (\frac) sind in JSON ungültig → verdoppeln
    try {
      daten = JSON.parse(text.slice(start, ende + 1).replace(/\\(?!["\\/bfnrtu])/g, '\\\\'))
    } catch {
      throw new Error('Die Antwort der KI war nicht lesbar. Bitte noch einmal versuchen.')
    }
  }
  if (!Array.isArray(daten)) throw new Error('Die KI hat keine Karten geliefert.')
  return daten
    .map((k: any) => ({
      vorderseite: latexReparieren(String(k?.vorne ?? k?.frage ?? k?.vorderseite ?? '')).trim(),
      rueckseite: latexReparieren(String(k?.hinten ?? k?.antwort ?? k?.rueckseite ?? '')).trim(),
    }))
    .filter((k) => k.vorderseite && k.rueckseite)
}

// Hat die KI z. B. \frac nur mit einem Backslash geschrieben, macht JSON daraus ein Steuerzeichen
// (\f, \t, \b, \r, \n). Hier wird das für typische LaTeX-Befehle wieder zurückverwandelt.
function latexReparieren(t: string): string {
  return t
    .replace(/\f/g, '\\f')
    .replace(/\x08/g, '\\b')
    .replace(/\t(?=[a-z])/g, '\\t')
    .replace(/\r(?=[a-z])/g, '\\r')
    .replace(/\n(?=(eq|u\b|u[ _^{]|abla|ot\b|ot[ {\\]|ewline|i\b))/g, '\\n')
}
