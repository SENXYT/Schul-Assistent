import { useCallback, useEffect, useRef, useState } from 'react'
import { istAndroid, istInstalliert, istIOS } from './platform'

// Spracheingabe über die Spracherkennung des Browsers (Web Speech API).
// - Startet NUR, wenn man auf den Knopf tippt, und stoppt beim Verlassen der Seite.
// - Es wird kein Ton gespeichert: Wir bekommen vom Browser nur den erkannten Text.
// - Chrome (Android) schickt den Ton dafür an Google-Server → braucht Internet.
//   Safari (iPad) erkennt teils auf dem Gerät, teils über Apple-Server.

// Der Browser nennt die Klasse je nach Hersteller anders
function erkennerKlasse(): any {
  const w = window as any
  return w.SpeechRecognition || w.webkitSpeechRecognition
}

export const spracheVerfuegbar = Boolean(erkennerKlasse())

// Erklärung, falls es auf diesem Gerät nicht oder nur eingeschränkt geht
export function spracheHinweis(): string | undefined {
  if (!spracheVerfuegbar) {
    return 'Dieser Browser hat keine eingebaute Spracherkennung. Tipp: Die Mikrofon-Taste auf der Bildschirmtastatur benutzen – das klappt fast überall.'
  }
  if (istIOS && istInstalliert) {
    return 'Hinweis: In der Homescreen-App auf dem iPad blockiert Apple die Spracherkennung manchmal. Dann in Safari öffnen oder die Mikrofon-Taste der Tastatur nutzen.'
  }
  return undefined
}

// Verständliche Fehlermeldungen
function fehlerText(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Kein Zugriff auf das Mikrofon oder die Spracherkennung. Bitte in den Browser-Einstellungen das Mikrofon für diese Seite erlauben. Alternative: Mikrofon-Taste der Tastatur.'
    case 'network':
      return 'Die Spracherkennung braucht eine Internetverbindung.'
    case 'audio-capture':
      return 'Kein Mikrofon gefunden.'
    case 'language-not-supported':
      return 'Deutsch wird von der Spracherkennung dieses Browsers nicht unterstützt.'
    default:
      return `Die Spracherkennung wurde unterbrochen (${code}).`
  }
}

// Einfache Sprachbefehle: "neue Zeile" und "neuer Absatz"
function befehleUmsetzen(text: string): string {
  return text
    .replace(/\s*\bneuer Absatz\b\s*/gi, '\n\n')
    .replace(/\s*\bneue Zeile\b\s*/gi, '\n')
}

// React-Hook. beiText bekommt jedes fertig erkannte Stück Text.
export function useSpracheingabe(beiText: (text: string) => void) {
  const [aktiv, setAktiv] = useState(false)
  const [zwischentext, setZwischentext] = useState('') // was gerade noch erkannt wird
  const [fehler, setFehler] = useState('')

  const erkenner = useRef<any>(null)
  const sollLaufen = useRef(false) // möchte der Nutzer gerade aufnehmen?
  const beiTextRef = useRef(beiText)
  beiTextRef.current = beiText

  const stoppen = useCallback(() => {
    sollLaufen.current = false
    setAktiv(false)
    setZwischentext('')
    try {
      erkenner.current?.stop()
    } catch {
      /* war schon aus */
    }
  }, [])

  const starten = useCallback(() => {
    const Klasse = erkennerKlasse()
    if (!Klasse || sollLaufen.current) return
    setFehler('')

    const r = new Klasse()
    r.lang = 'de-DE'
    r.interimResults = true // Zwischenergebnisse anzeigen, damit man sieht, dass es läuft
    // Chrome auf Android wiederholt im Dauer-Modus Text doppelt → dort Einzel-Modus mit Neustart
    r.continuous = !istAndroid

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

    erkenner.current = r
    sollLaufen.current = true
    try {
      r.start()
      setAktiv(true)
    } catch {
      sollLaufen.current = false
      setFehler('Die Spracherkennung konnte nicht gestartet werden.')
    }
  }, [])

  // Beim Verlassen der Seite oder wenn die App in den Hintergrund geht: Aufnahme beenden
  useEffect(() => {
    const beiVerstecken = () => {
      if (document.hidden) stoppen()
    }
    document.addEventListener('visibilitychange', beiVerstecken)
    return () => {
      document.removeEventListener('visibilitychange', beiVerstecken)
      sollLaufen.current = false
      try {
        erkenner.current?.abort()
      } catch {
        /* egal */
      }
    }
  }, [stoppen])

  return { aktiv, zwischentext, fehler, starten, stoppen }
}
