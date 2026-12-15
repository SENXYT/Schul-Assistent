import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { istNativeApp } from '../lib/platform'
import { geteiltesVerarbeiten, Teilen, type TeilenErgebnis } from '../lib/teilen'

// Nur in der Android-App: Wird etwas über "Teilen → Schul-Assistent" geschickt,
// verarbeitet die App es sofort und zeigt hier kurz, was passiert ist.

export default function TeilenEmpfang() {
  const navigate = useNavigate()
  const [schritt, setSchritt] = useState('')
  const [ergebnis, setErgebnis] = useState<TeilenErgebnis | null>(null)
  const [fehler, setFehler] = useState('')
  const laeuft = useRef(false)

  useEffect(() => {
    if (!istNativeApp) return
    async function abholen() {
      if (laeuft.current) return
      laeuft.current = true
      try {
        setFehler('')
        setErgebnis(null)
        setSchritt('Geteilter Inhalt wird gelesen …')
        const e = await geteiltesVerarbeiten(setSchritt)
        if (e) {
          setErgebnis(e)
          navigate(`/notizen/${e.notizId}`)
        }
      } catch (f) {
        setFehler((f as Error).message)
      } finally {
        setSchritt('')
        laeuft.current = false
      }
    }
    abholen() // falls die App gerade durch Teilen gestartet wurde
    const horcher = Teilen.addListener('geteilt', abholen) // falls sie schon offen war
    return () => {
      horcher.then((h) => h.remove())
    }
  }, [navigate])

  if (!schritt && !ergebnis && !fehler) return null
  const schliessen = () => {
    setErgebnis(null)
    setFehler('')
  }

  return (
    <div className="blatt-hintergrund">
      <div className="blatt" role="dialog" aria-modal="true" aria-live="polite">
        <h2>Geteilter Inhalt</h2>
        {schritt && <p role="status">{schritt}</p>}
        {fehler && <p className="meldung">Fehler: {fehler}</p>}
        {ergebnis && (
          <>
            <p>
              Als Mitschrift gespeichert{ergebnis.art === 'audio' ? ' (Audio in Text umgewandelt, die Aufnahme selbst wurde nicht gespeichert)' : ''}.
            </p>
            <p>
              Fach: {ergebnis.fach.fach ? <strong>{ergebnis.fach.fach.name}</strong> : <strong>keins</strong>} – {ergebnis.fach.text}.
            </p>
            {ergebnis.termine && (
              <p>
                {ergebnis.termine.eingetragen.length === 0
                  ? 'Keine Hausaufgaben oder Termine gefunden.'
                  : `${ergebnis.termine.eingetragen.length} ${ergebnis.termine.eingetragen.length === 1 ? 'Eintrag' : 'Einträge'} unter Termine eingetragen (unten in der Mitschrift prüfen).`}
                {ergebnis.termine.doppelt > 0 && ` ${ergebnis.termine.doppelt} schon vorhanden, nicht doppelt eingetragen.`}
              </p>
            )}
            {ergebnis.termineFehler && <p className="meldung">Termine konnten nicht erkannt werden: {ergebnis.termineFehler}</p>}
          </>
        )}
        {!schritt && (
          <div className="knopfgruppe">
            <button className="knopf haupt" onClick={schliessen}>
              OK
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
