import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { verkleinereBild } from '../lib/ki/bild'
import { bildAusZwischenablage, ladeGespraech, neuesGespraech, zwischenablageLesbar } from '../lib/gespraech'

// Die Knöpfe zum schnellen Fragen: Screenshot/Foto wählen, Bild aus der Zwischenablage, nur Text.
// Wird im Schnell-Knopf (unten rechts) und auf der Startseite benutzt.
// Wichtig: Die Bildauswahl muss direkt durch das Antippen starten (sonst blockiert Safari sie),
// deshalb sitzt das versteckte Datei-Feld hier und nicht erst auf der Seite "Fragen".

export default function SchnellFragen({ fertig }: { fertig?: () => void }) {
  const navigate = useNavigate()
  const dateiFeld = useRef<HTMLInputElement>(null)
  const [fehler, setFehler] = useState('')
  const [laedt, setLaedt] = useState(false)
  const altesGespraech = ladeGespraech().nachrichten.length > 0

  async function mitBild(datei: Blob) {
    setLaedt(true)
    setFehler('')
    try {
      neuesGespraech(await verkleinereBild(datei))
      fertig?.()
      navigate('/fragen')
    } catch (f) {
      setFehler((f as Error).message)
    }
    setLaedt(false)
  }

  async function ausZwischenablage() {
    setFehler('')
    try {
      await mitBild(await bildAusZwischenablage())
    } catch (f) {
      setFehler((f as Error).message)
    }
  }

  return (
    <div className="abschnitt">
      <button className="knopf haupt" onClick={() => dateiFeld.current?.click()} disabled={laedt}>
        {laedt ? 'Bild wird vorbereitet …' : 'Screenshot oder Foto wählen'}
      </button>
      {zwischenablageLesbar && (
        <button className="knopf" onClick={ausZwischenablage} disabled={laedt}>
          Bild aus Zwischenablage
        </button>
      )}
      <button
        className="knopf"
        onClick={() => {
          neuesGespraech()
          fertig?.()
          navigate('/fragen')
        }}
      >
        Ohne Bild fragen
      </button>
      {altesGespraech && (
        <button
          className="knopf"
          onClick={() => {
            fertig?.()
            navigate('/fragen')
          }}
        >
          Zum letzten Gespräch
        </button>
      )}
      <input
        ref={dateiFeld}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const datei = e.target.files?.[0]
          e.target.value = ''
          if (datei) mitBild(datei)
        }}
      />
      {fehler && <p className="meldung">Fehler: {fehler}</p>}
    </div>
  )
}
