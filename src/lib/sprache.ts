import { useCallback, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { istAndroid, istInstalliert, istIOS, istNativeApp } from './platform'
import { wiederErlaubenHilfe } from './berechtigungen'

// Spracheingabe – zwei Wege:
// 1. "Groq Whisper": Das Mikrofon nimmt in kurzen Stücken auf, jedes Stück geht an Groq
//    und kommt als Text zurück. Sehr genau, klappt auch in der iPad-Homescreen-App.
//    Der Ton liegt nur kurz im Arbeitsspeicher und wird NIE auf dem Gerät gespeichert.
// 2. "Browser": eingebaute Spracherkennung des Browsers (Web Speech API).
//    Chrome (Android) schickt den Ton dafür an Google, Safari teils an Apple.
//    In der Android-App: die Spracherkennung von Android selbst (Plugin), weil die
//    eingebaute Web-Ansicht keine Web Speech API hat.
// Beides startet NUR, wenn man auf den Knopf tippt, und stoppt beim Verlassen der Seite.

export type SpracheArt = 'automatisch' | 'groq' | 'browser'
export const EINSTELLUNG_SPRACHE = 'spracheArt'

// Der Browser nennt die Klasse je nach Hersteller anders
function erkennerKlasse(): any {
  const w = window as any
  return w.SpeechRecognition || w.webkitSpeechRecognition
}

const browserKann = istNativeApp || Boolean(erkennerKlasse())
const aufnahmeKann = Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined'

// Welche Art wird tatsächlich benutzt? (liest Einstellung + ob ein Groq-Schlüssel da ist)
export function useSpracheArt(): { art: 'groq' | 'browser' | null; gewaehlt: SpracheArt; geladen: boolean } {
  const daten = useLiveQuery(async () => ({
    gewaehlt: ((await db.einstellungen.get(EINSTELLUNG_SPRACHE))?.wert as SpracheArt) ?? 'automatisch',
    groq: Boolean((await db.einstellungen.get('geheim_schluessel_groq'))?.wert),
  }))
  const gewaehlt = daten?.gewaehlt ?? 'automatisch'
  const groqGeht = Boolean(daten?.groq) && aufnahmeKann
  let art: 'groq' | 'browser' | null = null
  if (gewaehlt === 'browser') art = browserKann ? 'browser' : null
  else if (gewaehlt === 'groq') art = groqGeht ? 'groq' : null
  else art = groqGeht ? 'groq' : browserKann ? 'browser' : null
  return { art, gewaehlt, geladen: Boolean(daten) }
}

// Erklärung, falls es auf diesem Gerät nicht oder nur eingeschränkt geht
export function spracheHinweis(art: 'groq' | 'browser' | null): string | undefined {
  if (art === null) {
    return aufnahmeKann
      ? 'Spracheingabe: Richte in den Einstellungen einen Groq-Schlüssel ein (sehr gute Erkennung), oder nutze die Mikrofon-Taste der Bildschirmtastatur.'
      : 'Dieser Browser kann keine Spracheingabe. Tipp: Die Mikrofon-Taste auf der Bildschirmtastatur benutzen.'
  }
  if (art === 'browser' && istIOS && istInstalliert) {
    return 'Hinweis: In der Homescreen-App auf dem iPad blockiert Apple die Spracherkennung des Browsers manchmal. Mit einem Groq-Schlüssel klappt es zuverlässiger.'
  }
  if (art === 'groq') return 'Spracheingabe über Groq Whisper: Der Text erscheint in Abschnitten, jeweils nach einer kurzen Sprechpause.'
  return undefined
}

// Verständliche Fehlermeldungen der Browser-Spracherkennung
function fehlerText(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Kein Zugriff auf das Mikrofon oder die Spracherkennung. ' + wiederErlaubenHilfe('Mikrofon')
    case 'network':
      return 'Die Spracherkennung des Browsers braucht Internet (oder ist gestört). Tipp: Groq-Schlüssel einrichten.'
    case 'audio-capture':
      return 'Kein Mikrofon gefunden.'
    case 'language-not-supported':
      return 'Deutsch wird von der Spracherkennung dieses Browsers nicht unterstützt.'
    default:
      return `Die Spracherkennung wurde unterbrochen (${code}).`
  }
}

// Einfache Sprachbefehle: "neue Zeile" und "neuer Absatz" (Whisper hängt oft einen Punkt an)
function befehleUmsetzen(text: string): string {
  return text
    .replace(/\s*\bneuer Absatz\b[.,!]?\s*/gi, '\n\n')
    .replace(/\s*\bneue Zeile\b[.,!]?\s*/gi, '\n')
}

// Whisper "hört" in Stille manchmal Sätze, die es aus Fernseh-Untertiteln kennt → wegwerfen
const ERFUNDEN = /untertitel|vielen dank (fürs|für's|für das) zuschauen|copyright|swr|zdf|ard|amara\.org|abonniert/i

// Ein Stück Ton an Groq schicken → Text
// dateiName: bei fertigen Dateien (z. B. aus dem Diktiergerät) der echte Name mit Endung
export async function groqTranskription(ton: Blob, signal?: AbortSignal, dateiName?: string): Promise<string> {
  const schluessel = (await db.einstellungen.get('geheim_schluessel_groq'))?.wert
  if (typeof schluessel !== 'string' || !schluessel) throw new Error('Kein Groq-Schlüssel eingerichtet.')
  const endung = ton.type.includes('mp4') ? 'm4a' : ton.type.includes('ogg') ? 'ogg' : 'webm'
  const name = dateiName && /\.[a-z0-9]{2,4}$/i.test(dateiName) ? dateiName : `aufnahme.${endung}`
  const form = new FormData()
  form.append('file', ton, name)
  form.append('model', 'whisper-large-v3-turbo')
  form.append('language', 'de')
  form.append('temperature', '0')
  form.append('response_format', 'json')
  const antwort = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    signal,
    headers: { Authorization: `Bearer ${schluessel}` },
    body: form,
  })
  const daten = await antwort.json().catch(() => null)
  if (!antwort.ok) {
    const s = antwort.status
    const grund = s === 401 ? 'Groq-Schlüssel ungültig' : s === 429 ? 'Groq-Limit erreicht, bitte kurz warten' : `Groq-Fehler (${s})`
    throw new Error(grund + (daten?.error?.message ? ': ' + String(daten.error.message).slice(0, 120) : ''))
  }
  return String(daten?.text ?? '').trim()
}

// React-Hook. beiText bekommt jedes fertig erkannte Stück Text.
export function useSpracheingabe(beiText: (text: string) => void) {
  const { art } = useSpracheArt()
  const [aktiv, setAktiv] = useState(false)
  const [zwischentext, setZwischentext] = useState('') // was gerade noch erkannt wird
  const [verarbeitet, setVerarbeitet] = useState(0) // wie viele Stücke gerade bei Groq sind
  const [fehler, setFehler] = useState('')

  const beiTextRef = useRef(beiText)
  beiTextRef.current = beiText
  const sollLaufen = useRef(false) // möchte der Nutzer gerade aufnehmen?
  const aufraeumen = useRef<() => void>(() => {}) // beendet die laufende Aufnahme

  const stoppen = useCallback(() => {
    sollLaufen.current = false
    setAktiv(false)
    aufraeumen.current()
  }, [])

  // ---------- Weg 1: Browser-Spracherkennung ----------
  const starteBrowser = useCallback(() => {
    const Klasse = erkennerKlasse()
    const r = new Klasse()
    r.lang = 'de-DE'
    r.interimResults = true // Zwischenergebnisse anzeigen, damit man sieht, dass es läuft
    // Chrome auf Android wiederholt im Dauer-Modus Text doppelt → dort Einzel-Modus mit Neustart
    r.continuous = !istAndroid

    // Text, der erkannt, aber noch nicht als "fertig" gemeldet wurde.
    // Manche Browser (v. a. Chrome auf Android) melden beim Stoppen nichts Fertiges mehr –
    // dann übernehmen wir am Ende diesen Text, damit nichts verloren geht.
    let offen = ''

    r.onresult = (e: any) => {
      let zwischen = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const stueck = e.results[i][0].transcript as string
        if (e.results[i].isFinal) {
          const fertig = befehleUmsetzen(stueck.trim())
          if (fertig) beiTextRef.current(fertig)
        } else {
          zwischen += stueck
        }
      }
      offen = zwischen
      setZwischentext(zwischen)
    }

    r.onerror = (e: any) => {
      // Stille oder bewusstes Stoppen sind keine echten Fehler
      if (e.error === 'no-speech' || e.error === 'aborted') return
      sollLaufen.current = false
      setFehler(fehlerText(e.error))
    }

    // Der Browser beendet die Erkennung nach einer Sprechpause von selbst → neu starten,
    // solange der Nutzer nicht auf "Stopp" getippt hat.
    r.onend = () => {
      const rest = befehleUmsetzen(offen.trim())
      offen = ''
      if (rest) beiTextRef.current(rest)
      setZwischentext('')
      if (sollLaufen.current) {
        try {
          r.start()
          return
        } catch {
          sollLaufen.current = false
        }
      }
      setAktiv(false)
    }

    aufraeumen.current = () => {
      try {
        r.stop() // stop (nicht abort), damit der letzte Text noch kommt
      } catch {
        /* war schon aus */
      }
    }
    r.start()
  }, [])

  // ---------- Weg 1b: Spracherkennung von Android (nur in der App) ----------
  // Android hört nach jeder Sprechpause auf. Wir prüfen deshalb regelmäßig, ob es noch zuhört,
  // übernehmen dann den erkannten Satz und starten neu – bis "Aufnahme stoppen" getippt wird.
  const starteNativ = useCallback(async () => {
    const { SpeechRecognition } = await import('@capacitor-community/speech-recognition')
    const { available } = await SpeechRecognition.available()
    if (!available) throw new Error('Auf diesem Gerät ist keine Spracherkennung eingerichtet (z. B. Google-App fehlt). Tipp: Groq-Schlüssel einrichten.')
    const recht = await SpeechRecognition.requestPermissions()
    if (recht.speechRecognition !== 'granted') {
      throw new Error('Kein Zugriff auf das Mikrofon. Erlauben unter Android-Einstellungen → Apps → Schul-Assistent → Berechtigungen.')
    }
    if (!sollLaufen.current) return

    let offen = '' // zuletzt erkannter (noch nicht übernommener) Satz
    const horcher = await SpeechRecognition.addListener('partialResults', (d) => {
      offen = d.matches?.[0] ?? offen
      setZwischentext(offen)
    })
    const uebernehmen = () => {
      const t = befehleUmsetzen(offen.trim())
      offen = ''
      setZwischentext('')
      if (t) beiTextRef.current(t)
    }
    const starte = () => SpeechRecognition.start({ language: 'de-DE', partialResults: true, popup: false, maxResults: 1 })
    await starte()

    let stillSeit = 0
    const zeitgeber = window.setInterval(async () => {
      const { listening } = await SpeechRecognition.isListening().catch(() => ({ listening: false }))
      if (listening) {
        stillSeit = 0
        return
      }
      // Kurz warten: Das endgültige Ergebnis kommt erst nach dem Ende des Zuhörens
      if (!stillSeit) stillSeit = Date.now()
      if (Date.now() - stillSeit < 700) return
      stillSeit = 0
      uebernehmen()
      if (sollLaufen.current) starte().catch(() => {})
    }, 300)

    aufraeumen.current = () => {
      clearInterval(zeitgeber)
      SpeechRecognition.stop().catch(() => {})
      // letzten Satz noch übernehmen, dann aufräumen
      setTimeout(() => {
        uebernehmen()
        horcher.remove()
      }, 800)
      aufraeumen.current = () => {}
    }
  }, [])

  // ---------- Weg 2: Aufnahme in Stücken + Groq Whisper ----------
  const starteGroq = useCallback(async (ton: AudioContext | null) => {
    const strom = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    if (!sollLaufen.current) {
      strom.getTracks().forEach((t) => t.stop())
      ton?.close().catch(() => {})
      return
    }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m))
    const abbruch = new AbortController()
    let warteschlange = Promise.resolve() // Stücke nacheinander übersetzen, damit die Reihenfolge stimmt

    // Lautstärke messen: zum Schneiden in Sprechpausen und um Stille nicht zu verschicken.
    // Der AudioContext wurde schon beim Tippen angelegt (sonst bleibt er auf dem iPad stumm).
    let analyse: AnalyserNode | null = null
    try {
      if (ton) {
        ton.resume().catch(() => {})
        analyse = ton.createAnalyser()
        analyse.fftSize = 1024
        ton.createMediaStreamSource(strom).connect(analyse)
      }
    } catch {
      analyse = null
    }
    let messungGeht = false // liefert die Messung echte Werte? (sonst einfach alles verschicken)
    const puffer = new Float32Array(1024)
    const lautstaerke = () => {
      if (!analyse) return 0
      analyse.getFloatTimeDomainData(puffer)
      let summe = 0
      for (const x of puffer) summe += x * x
      if (summe > 0) messungGeht = true
      return Math.sqrt(summe / puffer.length)
    }

    let aktuell: { rekorder: MediaRecorder; mitSprache: boolean } | null = null
    let stueckStart = 0
    let leiseSeit = 0
    let lautGehoert = false // wurde in diesem Stück überhaupt gesprochen?
    let zeitgeber = 0

    const stueckVerschicken = (daten: Blob[], mitSprache: boolean) => {
      if (!mitSprache || daten.length === 0) return
      const blob = new Blob(daten, { type: daten[0].type || mime || 'audio/webm' })
      setVerarbeitet((n) => n + 1)
      warteschlange = warteschlange.then(async () => {
        try {
          const text = await groqTranskription(blob, abbruch.signal)
          const sauber = befehleUmsetzen(text)
          if (sauber.trim() && !ERFUNDEN.test(sauber)) beiTextRef.current(sauber.trim())
        } catch (f) {
          if ((f as Error).name !== 'AbortError') setFehler((f as Error).message)
        } finally {
          setVerarbeitet((n) => n - 1)
        }
      })
    }

    // Ein neues Stück beginnen (der Rekorder wird für jedes Stück neu angelegt,
    // damit jedes Stück eine vollständige Audiodatei ist)
    const neuesStueck = () => {
      const daten: Blob[] = []
      const r = mime ? new MediaRecorder(strom, { mimeType: mime }) : new MediaRecorder(strom)
      const stueck = { rekorder: r, mitSprache: false }
      r.ondataavailable = (e) => e.data.size > 0 && daten.push(e.data)
      r.onstop = () => stueckVerschicken(daten, stueck.mitSprache)
      r.start()
      aktuell = stueck
      stueckStart = Date.now()
      leiseSeit = 0
      lautGehoert = false
    }

    const stueckBeenden = () => {
      if (aktuell && aktuell.rekorder.state !== 'inactive') {
        aktuell.mitSprache = lautGehoert || !messungGeht
        aktuell.rekorder.stop()
      }
    }

    // Alle 100 ms prüfen: Sprechpause nach mind. 8 s Aufnahme → Stück abschicken (max. 45 s)
    zeitgeber = window.setInterval(() => {
      const pegel = lautstaerke()
      const jetzt = Date.now()
      if (pegel > 0.008) {
        lautGehoert = true
        leiseSeit = 0
      } else if (!leiseSeit) leiseSeit = jetzt
      const dauer = jetzt - stueckStart
      const pause = leiseSeit && jetzt - leiseSeit > 700
      const grenze = messungGeht ? 45000 : 20000 // ohne Messung: feste 20-Sekunden-Stücke
      if ((dauer > 8000 && pause && lautGehoert) || dauer > grenze) {
        stueckBeenden()
        neuesStueck()
      }
      setZwischentext(lautGehoert || !messungGeht ? 'Höre zu …' : '')
    }, 100)

    neuesStueck()

    aufraeumen.current = () => {
      clearInterval(zeitgeber)
      stueckBeenden() // letztes Stück noch übersetzen lassen
      strom.getTracks().forEach((t) => t.stop())
      ton?.close().catch(() => {})
      setZwischentext('')
      aufraeumen.current = () => {}
    }
    // Beim Verlassen der Seite laufende Übersetzungen abbrechen
    abbruchRef.current = () => abbruch.abort()
  }, [])
  const abbruchRef = useRef<() => void>(() => {})

  const starten = useCallback(() => {
    if (!art || sollLaufen.current) return
    setFehler('')
    sollLaufen.current = true
    setAktiv(true)
    if (art === 'browser' && istNativeApp) {
      starteNativ().catch((f) => {
        sollLaufen.current = false
        setAktiv(false)
        setFehler((f as Error).message || 'Die Spracherkennung konnte nicht gestartet werden.')
      })
    } else if (art === 'browser') {
      try {
        starteBrowser()
      } catch {
        sollLaufen.current = false
        setAktiv(false)
        setFehler('Die Spracherkennung konnte nicht gestartet werden.')
      }
    } else {
      if (!navigator.onLine) {
        sollLaufen.current = false
        setAktiv(false)
        setFehler('Die Spracheingabe über Groq braucht Internet.')
        return
      }
      // AudioContext gleich beim Tippen anlegen (iPad erlaubt Ton nur direkt nach einer Berührung)
      let ton: AudioContext | null = null
      try {
        ton = new AudioContext()
      } catch {
        ton = null
      }
      starteGroq(ton).catch((f) => {
        ton?.close().catch(() => {})
        sollLaufen.current = false
        setAktiv(false)
        const name = (f as Error).name
        setFehler(
          name === 'NotAllowedError'
            ? 'Kein Zugriff auf das Mikrofon. ' + wiederErlaubenHilfe('Mikrofon')
            : name === 'NotFoundError'
              ? 'Kein Mikrofon gefunden.'
              : 'Die Aufnahme konnte nicht gestartet werden: ' + (f as Error).message,
        )
      })
    }
  }, [art, starteBrowser, starteGroq, starteNativ])

  // Beim Verlassen der Seite oder wenn die App in den Hintergrund geht: Aufnahme beenden
  useEffect(() => {
    const beiVerstecken = () => {
      if (document.hidden && sollLaufen.current) stoppen()
    }
    document.addEventListener('visibilitychange', beiVerstecken)
    return () => {
      document.removeEventListener('visibilitychange', beiVerstecken)
      sollLaufen.current = false
      aufraeumen.current()
      abbruchRef.current()
    }
  }, [stoppen])

  return {
    art, // 'groq', 'browser' oder null (= geht hier nicht)
    verfuegbar: art !== null,
    aktiv,
    zwischentext,
    verarbeitet: verarbeitet > 0, // wartet noch auf Text von Groq?
    fehler,
    starten,
    stoppen,
  }
}
