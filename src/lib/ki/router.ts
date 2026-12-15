import { db } from '../../db/db'
import {
  ANBIETER,
  KiFehler,
  erkenneAnbieter,
  ladeModellListe,
  sendeAn,
  waehleModelle,
  type Anfrage,
  type AnbieterId,
} from './anbieter'

// Der "Provider-Router": probiert die Anbieter der Reihe nach durch.
// Klappt einer nicht (Limit erreicht, Fehler, kein Netz), kommt der nächste dran.

// ---------- Einstellungen pro Anbieter ----------

export interface AnbieterEinstellung {
  id: AnbieterId
  aktiv: boolean
  modell: string
  bildModell: string // leer = dieser Anbieter bekommt keine Bilder
  tageslimit: number // 0 = kein eigenes Limit
  // Modelle wählt die App selbst (und wählt neu, wenn eins verschwindet).
  // Fehlt das Feld (ältere Daten), gilt: ja. Wer selbst ein Modell einträgt, schaltet es aus.
  automatisch?: boolean
}

const EINSTELLUNG_ANBIETER = 'kiAnbieter'
const EINSTELLUNG_ZAEHLER = 'kiZaehler'
const EINSTELLUNG_KOSTENLOS = 'kiNurKostenlos'

// ---------- Nur kostenlose Modelle? (Standard: ja) ----------

export async function ladeNurKostenlos(): Promise<boolean> {
  return (await db.einstellungen.get(EINSTELLUNG_KOSTENLOS))?.wert !== false
}

export async function speichereNurKostenlos(nur: boolean): Promise<void> {
  await db.einstellungen.put({ schluessel: EINSTELLUNG_KOSTENLOS, wert: nur })
}

// Modelle, aus denen "Automatisch" wählt: immer die kostenlosen.
// Nur wenn kostenpflichtige erlaubt sind UND es kein kostenloses gibt, auch die anderen.
async function ladeErlaubteModelle(id: AnbieterId, schluessel: string, signal?: AbortSignal) {
  const alle = await ladeModellListe(id, schluessel, signal)
  const frei = alle.filter((m) => m.kostenlos)
  return frei.length > 0 || (await ladeNurKostenlos()) ? frei : alle
}
// Beginnt mit "geheim_" → kommt nie in die Sicherung (siehe backup.ts)
const schluesselName = (id: AnbieterId) => `geheim_schluessel_${id}`

function standardEinstellungen(): AnbieterEinstellung[] {
  return ANBIETER.map((a) => ({
    id: a.id,
    aktiv: true,
    modell: a.standardModell,
    bildModell: a.standardBildModell,
    tageslimit: 0,
    automatisch: true,
  }))
}

// Liest die Anbieter-Liste (in der gespeicherten Reihenfolge)
export async function ladeAnbieterEinstellungen(): Promise<AnbieterEinstellung[]> {
  const gespeichert = (await db.einstellungen.get(EINSTELLUNG_ANBIETER))?.wert as AnbieterEinstellung[] | undefined
  const liste = Array.isArray(gespeichert) ? gespeichert.filter((e) => ANBIETER.some((a) => a.id === e.id)) : []
  // Falls ein Anbieter fehlt (z. B. neu dazugekommen), hinten anhängen
  for (const s of standardEinstellungen()) if (!liste.some((e) => e.id === s.id)) liste.push(s)
  return liste
}

export async function speichereAnbieterEinstellungen(liste: AnbieterEinstellung[]): Promise<void> {
  await db.einstellungen.put({ schluessel: EINSTELLUNG_ANBIETER, wert: liste })
}

// ---------- API-Schlüssel (nur auf diesem Gerät) ----------

export async function ladeSchluessel(id: AnbieterId): Promise<string> {
  const wert = (await db.einstellungen.get(schluesselName(id)))?.wert
  return typeof wert === 'string' ? wert : ''
}

export async function speichereSchluessel(id: AnbieterId, schluessel: string): Promise<void> {
  const sauber = schluessel.trim()
  if (sauber) await db.einstellungen.put({ schluessel: schluesselName(id), wert: sauber })
  else await db.einstellungen.delete(schluesselName(id))
}

// ---------- Automatisch einrichten: nur Schlüssel einfügen, den Rest macht die App ----------

// Fragt den Anbieter nach seinen Modellen und trägt passende ein.
export async function waehleModelleNeu(id: AnbieterId, schluessel?: string): Promise<{ modell: string; bildModell: string }> {
  const s = schluessel ?? (await ladeSchluessel(id))
  const modelle = await ladeErlaubteModelle(id, s)
  const wahl = waehleModelle(id, modelle)
  if (!wahl.modell) throw new Error('Der Anbieter bietet mit diesem Schlüssel gerade kein passendes (kostenloses) Modell an.')
  const liste = await ladeAnbieterEinstellungen()
  await speichereAnbieterEinstellungen(liste.map((e) => (e.id === id ? { ...e, ...wahl, automatisch: true } : e)))
  return wahl
}

export interface EinrichtungsErgebnis {
  id: AnbieterId
  name: string
  modell: string
  bildModell: string
}

// Ein eingefügter Schlüssel: Anbieter erkennen, prüfen, Modelle wählen, speichern, einschalten.
export async function richteSchluesselEin(roh: string): Promise<EinrichtungsErgebnis> {
  const schluessel = roh.trim().replace(/^["']|["']$/g, '')
  if (schluessel.length < 20) throw new Error('Das sieht nicht nach einem vollständigen Schlüssel aus.')
  if (!navigator.onLine) throw new Error('Kein Internet. Zum Einrichten muss das Gerät online sein.')

  // Erkannter Anbieter zuerst, danach zur Sicherheit die anderen
  const erkannt = erkenneAnbieter(schluessel)
  const reihenfolge = erkannt ? [erkannt] : ANBIETER.map((a) => a.id)
  let letzterFehler = ''
  for (const id of reihenfolge) {
    try {
      const modelle = await ladeErlaubteModelle(id, schluessel, AbortSignal.timeout(20000))
      const wahl = waehleModelle(id, modelle)
      if (!wahl.modell) throw new Error('kein passendes Modell gefunden')
      await speichereSchluessel(id, schluessel)
      const liste = await ladeAnbieterEinstellungen()
      await speichereAnbieterEinstellungen(
        liste.map((e) => (e.id === id ? { ...e, ...wahl, aktiv: true, automatisch: true } : e)),
      )
      pausiertBis.delete(id)
      return { id, name: ANBIETER.find((a) => a.id === id)!.name, ...wahl }
    } catch (f) {
      letzterFehler = (f as Error).name === 'TimeoutError' ? 'keine Antwort' : (f as Error).message
    }
  }
  if (!erkannt) throw new Error('Schlüssel nicht erkannt. Bitte prüfe, ob er vollständig kopiert wurde.')
  const name = ANBIETER.find((a) => a.id === erkannt)!.name
  throw new Error(`Das ist ein ${name}-Schlüssel, aber er funktioniert nicht: ${letzterFehler}`)
}

// ---------- Zähler: Anfragen pro Anbieter und Tag ----------

interface Zaehler {
  datum: string // "2026-12-15"
  anzahl: Partial<Record<AnbieterId, number>>
}

const heute = () => new Date().toLocaleDateString('sv') // ergibt "JJJJ-MM-TT" in Ortszeit

export async function ladeZaehler(): Promise<Partial<Record<AnbieterId, number>>> {
  const z = (await db.einstellungen.get(EINSTELLUNG_ZAEHLER))?.wert as Zaehler | undefined
  return z?.datum === heute() ? z.anzahl : {} // neuer Tag → wieder bei 0
}

async function zaehleHoch(id: AnbieterId): Promise<void> {
  const anzahl = await ladeZaehler()
  anzahl[id] = (anzahl[id] ?? 0) + 1
  await db.einstellungen.put({ schluessel: EINSTELLUNG_ZAEHLER, wert: { datum: heute(), anzahl } })
}

// ---------- Antwort-Cache ----------

const CACHE_TAGE = 7
const CACHE_MAX = 300

// Erzeugt einen kurzen "Fingerabdruck" der Anfrage
async function fingerabdruck(text: string): Promise<string> {
  if (crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
  }
  // Ersatz, falls crypto.subtle fehlt (nur bei unsicherer http-Verbindung)
  let h = 0
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0
  return `e${h}_${text.length}`
}

async function cacheSpeichern(schluessel: string, antwort: string, anbieter: string) {
  await db.kiCache.put({ schluessel, antwort, anbieter, zeit: Date.now() })
  // Alte Einträge aufräumen
  await db.kiCache.where('zeit').below(Date.now() - CACHE_TAGE * 86400000).delete()
  const anzahl = await db.kiCache.count()
  if (anzahl > CACHE_MAX) {
    const aelteste = await db.kiCache.orderBy('zeit').limit(anzahl - CACHE_MAX).primaryKeys()
    await db.kiCache.bulkDelete(aelteste)
  }
}

export async function cacheLeeren(): Promise<void> {
  await db.kiCache.clear()
}

// ---------- Texte kürzen (spart Limits) ----------

const MAX_ZEICHEN = 12000
const MAX_NACHRICHTEN = 10

// Zu lange Texte: Anfang und Ende behalten, Mitte weglassen
export function kuerzeText(text: string, max = MAX_ZEICHEN): string {
  if (text.length <= max) return text
  const vorne = Math.floor(max * 0.7)
  const hinten = max - vorne
  return text.slice(0, vorne) + '\n\n[… gekürzt …]\n\n' + text.slice(-hinten)
}

function kuerzeAnfrage(anfrage: Anfrage): Anfrage {
  return {
    ...anfrage,
    system: anfrage.system ? kuerzeText(anfrage.system, 4000) : undefined,
    nachrichten: anfrage.nachrichten.slice(-MAX_NACHRICHTEN).map((n) => ({ ...n, text: kuerzeText(n.text) })),
  }
}

// ---------- Kurze Pause nach "Limit erreicht" ----------

// Nach einem 429-Fehler wird der Anbieter 60 Sekunden übersprungen
const pausiertBis = new Map<AnbieterId, number>()

// Meldet der Anbieter, dass es das Modell nicht (mehr) gibt?
function modellFehlt(fehler: unknown): boolean {
  if (!(fehler instanceof KiFehler)) return false
  return fehler.status === 404 || (fehler.status === 400 && /model/i.test(fehler.message))
}

// ---------- Die Hauptfunktion ----------

export interface KiErgebnis {
  text: string
  anbieter: string // Name des Anbieters, der geantwortet hat
  ausCache: boolean
  hinweise: string[] // welche Anbieter vorher nicht geklappt haben
}

export interface KiOptionen {
  nurAnbieter?: AnbieterId // nur diesen einen probieren (z. B. für den Test-Knopf)
  ohneCache?: boolean
}

export async function frageKI(roheAnfrage: Anfrage, optionen: KiOptionen = {}): Promise<KiErgebnis> {
  if (!navigator.onLine) throw new Error('Kein Internet. Die KI funktioniert nur online.')

  const anfrage = kuerzeAnfrage(roheAnfrage)
  const mitBild = Boolean(anfrage.bild)

  // 1. Schon mal genau so gefragt? Dann Antwort aus dem Cache.
  const cacheSchluessel = await fingerabdruck(
    JSON.stringify([anfrage.system ?? '', anfrage.nachrichten, anfrage.bild?.base64 ?? '']),
  )
  if (!optionen.ohneCache) {
    const treffer = await db.kiCache.get(cacheSchluessel)
    if (treffer && treffer.zeit > Date.now() - CACHE_TAGE * 86400000) {
      return { text: treffer.antwort, anbieter: treffer.anbieter, ausCache: true, hinweise: [] }
    }
  }

  // 2. Anbieter der Reihe nach probieren
  const einstellungen = await ladeAnbieterEinstellungen()
  const zaehler = await ladeZaehler()
  const hinweise: string[] = []
  let irgendeinerBereit = false

  for (const e of einstellungen) {
    const info = ANBIETER.find((a) => a.id === e.id)!
    if (optionen.nurAnbieter && e.id !== optionen.nurAnbieter) continue
    if (!optionen.nurAnbieter && !e.aktiv) continue

    const schluessel = await ladeSchluessel(e.id)
    if (!schluessel) {
      if (optionen.nurAnbieter) hinweise.push(`${info.name}: kein API-Schlüssel eingetragen`)
      continue
    }
    const modell = mitBild ? e.bildModell.trim() : e.modell.trim()
    if (!modell) {
      hinweise.push(`${info.name}: ${mitBild ? 'kann keine Bilder' : 'kein Modell eingetragen'}`)
      continue
    }
    if (e.tageslimit > 0 && (zaehler[e.id] ?? 0) >= e.tageslimit) {
      hinweise.push(`${info.name}: eigenes Tageslimit (${e.tageslimit}) erreicht`)
      continue
    }
    if ((pausiertBis.get(e.id) ?? 0) > Date.now()) {
      hinweise.push(`${info.name}: kurz pausiert wegen Limit`)
      continue
    }

    irgendeinerBereit = true
    const abbruch = new AbortController()
    const zeitUeberschreitung = setTimeout(() => abbruch.abort(), 60000)
    try {
      await zaehleHoch(e.id)
      let text: string
      try {
        text = await sendeAn(e.id, schluessel, modell, anfrage, abbruch.signal)
      } catch (fehler) {
        // Modell gibt es nicht mehr? Dann selbst ein neues wählen und noch einmal versuchen.
        if (!modellFehlt(fehler) || e.automatisch === false) throw fehler
        const neu = await waehleModelleNeu(e.id, schluessel)
        const neuesModell = mitBild ? neu.bildModell : neu.modell
        if (!neuesModell || neuesModell === modell) throw fehler
        text = await sendeAn(e.id, schluessel, neuesModell, anfrage, abbruch.signal)
      }
      await cacheSpeichern(cacheSchluessel, text, info.name)
      return { text, anbieter: info.name, ausCache: false, hinweise }
    } catch (fehler) {
      if (fehler instanceof KiFehler && fehler.status === 429) pausiertBis.set(e.id, Date.now() + 60000)
      const meldung =
        (fehler as Error).name === 'AbortError'
          ? 'keine Antwort nach 60 Sekunden'
          : fehler instanceof KiFehler
            ? fehler.message
            : 'Verbindung fehlgeschlagen (Netz oder vom Browser blockiert)'
      hinweise.push(`${info.name}: ${meldung}`)
    } finally {
      clearTimeout(zeitUeberschreitung)
    }
  }

  // 3. Keiner hat geklappt
  if (!irgendeinerBereit && hinweise.length === 0) {
    throw new Error('Kein KI-Anbieter eingerichtet. Trage in den Einstellungen mindestens einen API-Schlüssel ein.')
  }
  throw new Error('Kein Anbieter konnte antworten:\n• ' + hinweise.join('\n• '))
}
