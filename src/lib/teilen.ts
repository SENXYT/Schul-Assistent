import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { db } from '../db/db'
import { fachZuordnen, type Zuordnung } from './fachZuordnung'
import { termineAusNotizEintragen, type ErkennungsErgebnis } from './extraktion'
import { groqTranskription } from './sprache'
import { alsISO } from './termine'

// Teilen-Empfang (nur Android-App): Text oder Audiodateien aus anderen Apps
// (z. B. Samsung-Diktiergerät) über "Teilen → Schul-Assistent" annehmen und sofort verarbeiten:
// Audio → Text (Groq Whisper) → Mitschrift anlegen → Fach zuordnen → Termine erkennen.

interface Geteiltes {
  art: 'nichts' | 'text' | 'audio' | 'unbekannt'
  geteiltUm?: number
  text?: string
  betreff?: string
  name?: string
  mime?: string
  pfad?: string // vorübergehende Kopie der Audiodatei (wird danach gelöscht)
  groesse?: number
  zuGross?: boolean
  aufgenommenUm?: number // wann die Aufnahme gemacht wurde (falls die App das mitteilt)
}

interface TeilenPlugin {
  holeGeteiltes(): Promise<Geteiltes>
  aufraeumen(): Promise<void>
  addListener(name: 'geteilt', f: () => void): Promise<PluginListenerHandle>
}

export const Teilen = registerPlugin<TeilenPlugin>('Teilen')

export interface TeilenErgebnis {
  notizId: number
  fach: Zuordnung
  termine?: ErkennungsErgebnis
  termineFehler?: string
  art: 'text' | 'audio'
}

const zwei = (n: number) => String(n).padStart(2, '0')

// Geteilten Inhalt holen und verarbeiten. schritt() meldet, was gerade passiert.
// Gibt null zurück, wenn nichts geteilt wurde.
export async function geteiltesVerarbeiten(schritt: (text: string) => void): Promise<TeilenErgebnis | null> {
  const g = await Teilen.holeGeteiltes()
  if (g.art === 'nichts') return null
  if (g.art === 'unbekannt') throw new Error(`Diese Art von Inhalt (${g.mime || 'unbekannt'}) kann die App nicht verarbeiten. Geht: Text und Audiodateien.`)

  let text = ''
  let titel = ''
  const zeit = new Date(g.aufgenommenUm ?? g.geteiltUm ?? Date.now())

  if (g.art === 'audio') {
    if (g.zuGross) {
      throw new Error(`Die Audiodatei ist zu groß (${Math.round((g.groesse ?? 0) / 1048576)} MB). Groq nimmt höchstens 25 MB – das sind etwa 25 Minuten im Diktiergerät bei normaler Qualität. Tipp: Aufnahme kürzen oder in geringerer Qualität aufnehmen.`)
    }
    try {
      if (!navigator.onLine) throw new Error('Kein Internet. Audio kann nur online in Text umgewandelt werden.')
      schritt('Audio wird in Text umgewandelt (Groq Whisper) …')
      // Die vorübergehende Kopie über die App-interne Adresse lesen
      const antwort = await fetch(Capacitor.convertFileSrc(g.pfad!))
      const blob = await antwort.blob()
      const typ = g.mime && g.mime !== 'application/octet-stream' ? g.mime : blob.type
      text = await groqTranskription(new Blob([blob], { type: typ }), undefined, g.name)
    } catch (f) {
      const meldung = (f as Error).message
      if (/Groq-Schlüssel/.test(meldung) && !/ungültig/.test(meldung)) {
        throw new Error('Für Audio braucht die App einen Groq-Schlüssel (kostenlos). Trage ihn unter Einstellungen → KI-Anbieter ein und teile die Aufnahme dann noch einmal.')
      }
      throw f
    } finally {
      // Audio wird nie aufbewahrt: Kopie sofort löschen
      await Teilen.aufraeumen().catch(() => {})
    }
    if (!text.trim()) throw new Error('In der Aufnahme wurde kein Text erkannt.')
    titel = `Sprachaufnahme ${zwei(zeit.getDate())}.${zwei(zeit.getMonth() + 1)}. ${zwei(zeit.getHours())}:${zwei(zeit.getMinutes())}`
  } else {
    text = (g.text ?? '').trim()
    if (!text) throw new Error('Der geteilte Text war leer.')
    titel = (g.betreff ?? '').trim()
  }

  schritt('Fach wird zugeordnet …')
  const fach = await fachZuordnen(zeit, text)

  const notizId = (await db.notizen.add({
    fachId: fach.fach?.id ?? 0, // 0 = noch ohne Fach (in der Mitschrift wählbar)
    datum: alsISO(zeit),
    titel,
    text,
    erstelltAm: Date.now(),
    quelle: g.art === 'audio' ? 'geteilt-audio' : 'geteilt-text',
  })) as number

  const ergebnis: TeilenErgebnis = { notizId, fach, art: g.art }
  schritt('Hausaufgaben und Termine werden gesucht …')
  try {
    ergebnis.termine = await termineAusNotizEintragen((await db.notizen.get(notizId))!)
  } catch (f) {
    ergebnis.termineFehler = (f as Error).message.split('\n')[0]
  }
  return ergebnis
}
