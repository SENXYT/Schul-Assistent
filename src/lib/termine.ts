import type { Stunde, Termin } from '../db/db'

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
function ausISO(iso: string): Date {
  const [j, m, t] = iso.split('-').map(Number)
  return new Date(j, m - 1, t)
}

// In wie vielen Tagen? (0 = heute, 1 = morgen, -1 = gestern)
export function tageBis(iso: string, heute = new Date()): number {
  const h = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate())
  return Math.round((ausISO(iso).getTime() - h.getTime()) / 86400000)
}

// Wann ist das Fach das nächste Mal dran (ab morgen)? Gibt ein Datum zurück oder undefined.
export function naechsteStunde(fachId: number, stunden: Stunde[], heute = new Date()): string | undefined {
  const tage = new Set(stunden.filter((s) => s.fachId === fachId).map((s) => s.tag))
  if (tage.size === 0) return undefined
  for (let i = 1; i <= 14; i++) {
    const d = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + i)
    if (tage.has(d.getDay())) return alsISO(d)
  }
  return undefined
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
