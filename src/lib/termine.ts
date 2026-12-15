import type { PlanStunde, Stunde, Termin } from '../db/db'

// Helfer für Hausaufgaben und Termine.

export const ARTEN: { id: Termin['art']; name: string }[] = [
  { id: 'hausaufgabe', name: 'Hausaufgabe' },
  { id: 'klausur', name: 'Klausur' },
  { id: 'sonstiges', name: 'Sonstiges' },
]

export const artName = (art: Termin['art']) => ARTEN.find((a) => a.id === art)?.name ?? art

// Datum → "2026-12-15" (Ortszeit)
export function alsISO(d: Date): string {
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
}

// "2026-12-15" → Datum um Mitternacht (Ortszeit)
export function ausISO(iso: string): Date {
  const [j, m, t] = iso.split('-').map(Number)
  return new Date(j, m - 1, t)
}

// In wie vielen Tagen? (0 = heute, 1 = morgen, -1 = gestern)
export function tageBis(iso: string, heute = new Date()): number {
  const h = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate())
  return Math.round((ausISO(iso).getTime() - h.getTime()) / 86400000)
}

// Die nächsten Termine, an denen ein Fach Unterricht hat (nach "ab", also ab dem Folgetag).
// Gibt es Daten aus dem WebUntis-Abgleich (plan), zählen dort Ausfälle nicht und Vertretungen mit.
// Für Tage, die der Abgleich nicht abdeckt, gilt der normale Wochenplan.
export function naechsteStunden(
  fachId: number,
  stunden: Stunde[],
  anzahl = 1,
  ab = new Date(),
  plan: PlanStunde[] = [],
): string[] {
  const tage = new Set(stunden.filter((s) => s.fachId === fachId).map((s) => s.tag))
  const planEnde = plan.reduce((max, p) => (p.datum > max ? p.datum : max), '')
  const ergebnis: string[] = []
  for (let i = 1; i <= 60 && ergebnis.length < anzahl; i++) {
    const iso = alsISO(new Date(ab.getFullYear(), ab.getMonth(), ab.getDate() + i))
    const wochentag = ausISO(iso).getDay()
    if (iso <= planEnde) {
      // Dieser Tag ist im echten Plan: Findet dort Unterricht im Fach statt?
      if (plan.some((p) => p.datum === iso && p.fachId === fachId && p.art !== 'entfall')) ergebnis.push(iso)
    } else if (tage.has(wochentag)) {
      ergebnis.push(iso)
    }
  }
  return ergebnis
}

// Wann ist das Fach das nächste Mal dran (ab morgen)? Gibt ein Datum zurück oder undefined.
export function naechsteStunde(fachId: number, stunden: Stunde[], heute = new Date(), plan: PlanStunde[] = []): string | undefined {
  return naechsteStunden(fachId, stunden, 1, heute, plan)[0]
}

// ---------- Doppelte Einträge erkennen ----------
// Gleiche Aufgabe aus zwei Quellen (z. B. WebUntis und Mitschrift) soll nur einmal in der Liste stehen.

// Wichtige Wörter eines Textes (klein, ohne Füllwörter), Zahlen zählen mit ("54", "3a")
function woerter(text: string): Set<string> {
  const fuell = new Set(['und', 'oder', 'die', 'der', 'das', 'den', 'dem', 'ein', 'eine', 'bis', 'zum', 'zur', 'für', 'mit', 'von', 'auf', 'aus', 'seite', 'nr', 'aufgabe', 'aufgaben', 'hausaufgabe', 'hausaufgaben', 'ha'])
  return new Set(
    text
      .toLowerCase()
      .replace(/s\.\s*(\d)/g, '$1')
      .split(/[^a-zäöüß0-9]+/)
      .filter((w) => w && (w.length >= 3 || /\d/.test(w)) && !fuell.has(w)),
  )
}

// Wie ähnlich sind zwei Texte? 0 = gar nicht, 1 = gleich
export function aehnlichkeit(a: string, b: string): number {
  const wa = woerter(a)
  const wb = woerter(b)
  if (wa.size === 0 || wb.size === 0) return 0
  let gemeinsam = 0
  for (const w of wa) if (wb.has(w)) gemeinsam++
  return gemeinsam / Math.min(wa.size, wb.size)
}

// Ist "neu" wahrscheinlich derselbe Eintrag wie "alt"?
export function istDuplikat(neu: Pick<Termin, 'art' | 'fachId' | 'datum' | 'titel' | 'notiz'>, alt: Termin): boolean {
  if (neu.fachId !== undefined && alt.fachId !== undefined && neu.fachId !== alt.fachId) return false
  const abstand = Math.abs(tageBis(neu.datum, ausISO(alt.datum)))
  // Zwei Klausuren im selben Fach am (fast) selben Tag sind dieselbe
  if (neu.art === 'klausur' && alt.art === 'klausur') return abstand <= 1 && neu.fachId !== undefined
  if (neu.art === 'klausur' || alt.art === 'klausur') return false
  if (abstand > 3) return false
  const textNeu = `${neu.titel} ${neu.notiz ?? ''}`
  const textAlt = `${alt.titel} ${alt.notiz ?? ''}`
  return aehnlichkeit(textNeu, textAlt) >= 0.5 || (abstand === 0 && aehnlichkeit(neu.titel, alt.titel) >= 0.34)
}

// "heute", "morgen", "in 3 Tagen", "seit gestern fällig" …
export function wannText(iso: string, heute = new Date()): string {
  const n = tageBis(iso, heute)
  if (n === 0) return 'heute'
  if (n === 1) return 'morgen'
  if (n === 2) return 'übermorgen'
  if (n > 2) return `in ${n} Tagen`
  if (n === -1) return 'seit gestern fällig'
  return `seit ${-n} Tagen fällig`
}

// Einteilung der Liste
export type Gruppe = 'ueberfaellig' | 'heute' | 'morgen' | 'woche' | 'spaeter'

export const GRUPPEN: { id: Gruppe; name: string }[] = [
  { id: 'ueberfaellig', name: 'Überfällig' },
  { id: 'heute', name: 'Heute' },
  { id: 'morgen', name: 'Morgen' },
  { id: 'woche', name: 'Nächste 7 Tage' },
  { id: 'spaeter', name: 'Später' },
]

export function gruppeVon(iso: string, heute = new Date()): Gruppe {
  const n = tageBis(iso, heute)
  if (n < 0) return 'ueberfaellig'
  if (n === 0) return 'heute'
  if (n === 1) return 'morgen'
  if (n <= 7) return 'woche'
  return 'spaeter'
}
