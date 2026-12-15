import { registerPlugin } from '@capacitor/core'
import { db, type Fach, type PlanStunde, type Termin } from '../db/db'
import { FACH_FARBEN } from './farben'
import { FAECHER as BEKANNTE_FAECHER } from './meinPlan'
import { ladeRaster, speichereRaster } from './stundenplan'
import { alsISO, istDuplikat } from './termine'
import { baueWochenplan } from './webuntis'
import { istNativeApp } from './platform'

// WebUntis-Abgleich (nur in der Android-App).
// Der Abgleich selbst läuft nativ in Android (auch im Hintergrund, siehe android/.../UntisSync.java)
// und legt die Daten in einer Datei ab. Hier werden diese Daten in die App-Datenbank übernommen.

export interface UntisStatus {
  angemeldet: boolean
  server?: string
  schule?: string
  benutzer?: string
  intervall: number // Minuten zwischen zwei Abgleichen
  letzterSync: number // Zeitstempel (0 = noch nie)
  letzterFehler: string
  benachrichtigungen: boolean
}

export interface UntisSchule {
  name: string
  ort: string
  server: string
  schule: string
}

interface UntisPlugin {
  schuleSuchen(o: { suche: string }): Promise<{ schulen: UntisSchule[] }>
  anmelden(o: { server: string; schule: string; benutzer: string; passwort: string }): Promise<void>
  abmelden(): Promise<void>
  status(): Promise<UntisStatus>
  synchronisieren(): Promise<void>
  holeDaten(): Promise<{ daten: string | null }>
  setzeIntervall(o: { minuten: number }): Promise<void>
  benachrichtigungenErlauben(): Promise<{ erlaubt: boolean }>
}

// Die Verbindung zum Android-Teil. Im Browser gibt es sie nicht (dann nie aufrufen).
export const Untis = registerPlugin<UntisPlugin>('Untis')

export const EINSTELLUNG_PLAN_UEBERNEHMEN = 'untisPlanUebernehmen'
const EINSTELLUNG_ZULETZT = 'untisZuletztUebernommen'

// So sehen die Daten aus, die der Android-Teil liefert
interface UntisDaten {
  zeit: number
  stunden?: { datum: string; beginn: string; ende: string; fach: string; fachLang: string; raum: string; art: PlanStunde['art']; info: string }[]
  hausaufgaben?: { id: string; fach: string; datum: string; gestellt: string; text: string; bemerkung: string; erledigt: boolean }[]
  klausuren?: { id: string; fach: string; datum: string; beginn: string; name: string; art: string; text: string }[]
  hinweise?: string[]
}

export interface AbgleichErgebnis {
  neu: number // neue Hausaufgaben/Klausuren
  zusammengefuehrt: number // schon vorhandene (z. B. aus Mitschrift) erkannt
  stunden: number
  hinweise: string[]
}

const klein = (t: string) => t.trim().toLowerCase()

// Fach in der App zu einem WebUntis-Fach finden ("M" / "Mathematik").
// Reihenfolge: gespeichertes Kürzel → gleicher Name → bekanntes Kürzel aus dem eigenen Plan → Name beginnt so.
export function fachFinden(kurz: string, lang: string, faecher: Fach[]): Fach | undefined {
  const k = klein(kurz)
  const l = klein(lang)
  if (!k && !l) return undefined
  return (
    faecher.find((f) => f.kuerzel && klein(f.kuerzel) === k) ??
    faecher.find((f) => klein(f.name) === l || klein(f.name) === k) ??
    faecher.find((f) => {
      const bekannt = BEKANNTE_FAECHER.find((b) => klein(b.kuerzel) === k)
      return bekannt !== undefined && klein(f.name) === klein(bekannt.name)
    }) ??
    // Kurs-Bezeichnungen wie "M-GK1" oder "PH L1": Teil vor dem Trennzeichen probieren
    (k.match(/^[a-zäöü]+/) && k.match(/^[a-zäöü]+/)![0] !== k ? fachFinden(k.match(/^[a-zäöü]+/)![0], '', faecher) : undefined) ??
    (l.length >= 4 ? faecher.find((f) => klein(f.name).startsWith(l) || l.startsWith(klein(f.name))) : undefined)
  )
}

// Kurzer Titel für die Liste: erste Zeile, höchstens 80 Zeichen
function kurzerTitel(text: string): string {
  const zeile = text.trim().split('\n')[0].trim()
  return zeile.length > 80 ? zeile.slice(0, 80) + ' …' : zeile
}

// Die vom Android-Teil abgelegten Daten in die Datenbank übernehmen.
// Gibt null zurück, wenn es nichts Neues gibt.
export async function untisDatenUebernehmen(text: string, immer = false): Promise<AbgleichErgebnis | null> {
  const daten = JSON.parse(text) as UntisDaten
  const zuletzt = Number((await db.einstellungen.get(EINSTELLUNG_ZULETZT))?.wert ?? 0)
  if (!immer && daten.zeit <= zuletzt) return null

  const ergebnis: AbgleichErgebnis = { neu: 0, zusammengefuehrt: 0, stunden: 0, hinweise: daten.hinweise ?? [] }
  const heute = alsISO(new Date())

  await db.transaction('rw', [db.faecher, db.planStunden, db.stunden, db.termine, db.einstellungen], async () => {
    const faecher = await db.faecher.toArray()

    // Fach suchen; das Kürzel merken, damit es nächstes Mal sicher klappt
    const kurzZuLang = new Map<string, string>()
    for (const s of daten.stunden ?? []) if (s.fach && s.fachLang) kurzZuLang.set(klein(s.fach), s.fachLang)
    const fachFuer = async (kurz: string, lang = ''): Promise<Fach | undefined> => {
      const fach = fachFinden(kurz, lang || kurzZuLang.get(klein(kurz)) || '', faecher)
      if (fach && !fach.kuerzel && kurz.trim()) {
        fach.kuerzel = kurz.trim()
        await db.faecher.update(fach.id!, { kuerzel: fach.kuerzel })
      }
      return fach
    }

    // 1. Konkrete Stunden (mit Ausfällen/Vertretungen) komplett ersetzen
    if (daten.stunden) {
      const plan: PlanStunde[] = []
      for (const s of daten.stunden) {
        let fach = await fachFuer(s.fach, s.fachLang)
        // Unbekanntes Fach im Stundenplan: anlegen, aber erst einmal "nicht genutzt"
        if (!fach && s.fach && s.art !== 'entfall') {
          const benutzt = new Set(faecher.map((f) => f.farbe))
          fach = {
            name: s.fachLang || s.fach,
            kuerzel: s.fach,
            kurs: 'GK',
            nutzen: false,
            farbe: FACH_FARBEN.find((f) => !benutzt.has(f)) ?? FACH_FARBEN[faecher.length % FACH_FARBEN.length],
          }
          fach.id = (await db.faecher.add(fach)) as number
          faecher.push(fach)
        }
        plan.push({ datum: s.datum, beginn: s.beginn, ende: s.ende, fachId: fach?.id, fachText: s.fachLang || s.fach, raum: s.raum, art: s.art, info: s.info })
      }
      await db.planStunden.clear()
      await db.planStunden.bulkAdd(plan)
      ergebnis.stunden = plan.length

      // 2. Wochenplan daraus ableiten (wenn gewünscht): je Tag und Stunde das häufigste reguläre Fach
      const uebernehmen = (await db.einstellungen.get(EINSTELLUNG_PLAN_UEBERNEHMEN))?.wert !== false
      if (uebernehmen) {
        const regulär = plan.filter((p) => p.fachId !== undefined && (p.art === 'normal' || p.art === 'geaendert'))
        // Das bisherige Zeitraster als "Platzhalter-Stunden" an Tag 0 mitgeben: So bleiben auch Stunden im Raster,
        // in denen du nie Unterricht hast (z. B. Freistunden), und die Nummerierung (1. Std., 2. Std. …) stimmt.
        const platzhalter = (await ladeRaster()).map((z) => ({ titel: '', raum: '', tag: 0, beginn: z.beginn, ende: z.ende }))
        const woche = baueWochenplan([
          ...platzhalter,
          ...regulär.map((p) => {
            const [j, m, t] = p.datum.split('-').map(Number)
            return { titel: String(p.fachId), raum: p.raum, tag: new Date(j, m - 1, t).getDay(), beginn: p.beginn, ende: p.ende }
          }),
        ])
        const echte = woche.stunden.filter((s) => s.tag >= 1 && s.titel)
        if (echte.length >= 5) {
          await db.stunden.clear()
          await db.stunden.bulkAdd(echte.map((s) => ({ tag: s.tag, stunde: s.stunde, fachId: Number(s.titel), raum: s.raum || undefined })))
          await speichereRaster(woche.raster)
        }
      }
    }

    // 3. Hausaufgaben und Klausuren
    const termine = await db.termine.toArray()
    const eintragen = async (untisId: string, neu: Omit<Termin, 'id' | 'erstelltAm'>) => {
      const vorhanden = termine.find((t) => t.untisId === untisId)
      if (vorhanden) {
        // Schon da: nur Datum nachziehen und "erledigt" aus WebUntis übernehmen
        const felder: Partial<Termin> = {}
        if (vorhanden.datum !== neu.datum) felder.datum = neu.datum
        if (neu.erledigt && !vorhanden.erledigt) felder.erledigt = true
        if (Object.keys(felder).length) await db.termine.update(vorhanden.id!, felder)
        return
      }
      // Gibt es den Eintrag schon aus einer Mitschrift oder von Hand? Dann nur verknüpfen.
      const doppelt = termine.find((t) => !t.untisId && istDuplikat(neu, t))
      if (doppelt) {
        await db.termine.update(doppelt.id!, { untisId })
        doppelt.untisId = untisId
        ergebnis.zusammengefuehrt++
        return
      }
      if (neu.datum < heute) return // Vergangenes nicht nachtragen
      const termin: Termin = { ...neu, untisId, quelle: 'untis', pruefen: true, erstelltAm: Date.now() }
      termin.id = (await db.termine.add(termin)) as number
      termine.push(termin)
      ergebnis.neu++
    }

    for (const h of daten.hausaufgaben ?? []) {
      const fach = await fachFuer(h.fach)
      const lang = h.text.length > 80 || h.text.includes('\n')
      const notiz = [lang ? h.text : '', h.bemerkung, fach ? '' : h.fach ? `Fach in WebUntis: ${h.fach}` : ''].filter(Boolean).join('\n')
      await eintragen(h.id, {
        art: 'hausaufgabe',
        fachId: fach?.id,
        titel: kurzerTitel(h.text),
        notiz: notiz || undefined,
        datum: h.datum,
        erledigt: h.erledigt,
      })
    }
    for (const k of daten.klausuren ?? []) {
      const fach = await fachFuer(k.fach)
      const notiz = [k.beginn ? `Beginn: ${k.beginn} Uhr` : '', k.art, k.text, fach ? '' : `Fach in WebUntis: ${k.fach}`].filter(Boolean).join('\n')
      await eintragen(k.id, {
        art: 'klausur',
        fachId: fach?.id,
        titel: k.name || `Klausur ${fach?.name ?? k.fach}`,
        notiz: notiz || undefined,
        datum: k.datum,
        erledigt: false,
      })
    }

    await db.einstellungen.put({ schluessel: EINSTELLUNG_ZULETZT, wert: daten.zeit })
    await db.einstellungen.put({ schluessel: 'untisHinweise', wert: ergebnis.hinweise })
  })
  return ergebnis
}

// Holt die neuesten Daten vom Android-Teil und übernimmt sie (falls neu). Im Browser: nichts.
export async function untisNeuesUebernehmen(immer = false): Promise<AbgleichErgebnis | null> {
  if (!istNativeApp) return null
  const { daten } = await Untis.holeDaten()
  if (!daten) return null
  return untisDatenUebernehmen(daten, immer)
}

// Beim Start der App und immer, wenn sie wieder in den Vordergrund kommt: neue Daten übernehmen
export function untisBeimStartAbholen(): void {
  if (!istNativeApp) return
  const holen = () => untisNeuesUebernehmen().catch((f) => console.error('WebUntis:', f))
  holen()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') holen()
  })
}
