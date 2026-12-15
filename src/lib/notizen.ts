import { db, type Notiz } from '../db/db'

// Kleine Helfer rund um Mitschriften (Notizen).

// Heutiges Datum als "2026-12-15" – in Ortszeit (toISOString wäre UTC und kann den Tag verschieben)
export function heuteISO(): string {
  const d = new Date()
  const zwei = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`
}

// "2026-12-15" → "Di, 15.12.2026"
export function datumSchoen(iso: string): string {
  const [j, m, t] = iso.split('-').map(Number)
  if (!j || !m || !t) return iso
  const d = new Date(j, m - 1, t)
  const tag = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()]
  return `${tag}, ${String(t).padStart(2, '0')}.${String(m).padStart(2, '0')}.${j}`
}

// Neue, leere Mitschrift für ein Fach anlegen. Gibt die Nummer (id) zurück.
export async function neueNotiz(fachId: number): Promise<number> {
  const id = await db.notizen.add({
    fachId,
    datum: heuteISO(),
    titel: '',
    text: '',
    erstelltAm: Date.now(),
  })
  return id as number
}

// Was in der Liste als Überschrift steht: Titel, sonst erste Zeile, sonst "Ohne Titel"
export function notizTitel(n: Notiz): string {
  if (n.titel.trim()) return n.titel.trim()
  const ersteZeile = n.text.trim().split('\n')[0]
  if (ersteZeile) return ersteZeile.length > 60 ? ersteZeile.slice(0, 60) + ' …' : ersteZeile
  return 'Ohne Titel'
}

// Leere Mitschriften (kein Titel, kein Text) wegräumen – außer der gerade geöffneten
export async function leereNotizenLoeschen(ausser?: number): Promise<void> {
  const leer = await db.notizen.filter((n) => !n.titel.trim() && !n.text.trim() && n.id !== ausser).primaryKeys()
  if (leer.length) await db.notizen.bulkDelete(leer)
}
