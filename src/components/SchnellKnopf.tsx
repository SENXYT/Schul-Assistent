import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import SchnellFragen from './SchnellFragen'

// Der Schnell-Knopf unten rechts: von jeder Seite aus mit zwei Fingertipps eine Frage zum Screenshot stellen.
// Auf der Seite "Fragen" selbst wird er nicht gebraucht.

export default function SchnellKnopf() {
  const ort = useLocation()
  const [offen, setOffen] = useState(false)
  if (ort.pathname === '/fragen') return null

  return (
    <>
      <button className="knopf haupt schnell-knopf" onClick={() => setOffen(true)}>
        Fragen
      </button>
      {offen && (
        <div className="blatt-hintergrund" onClick={() => setOffen(false)}>
          <div className="blatt" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Schnell fragen</h2>
            <SchnellFragen fertig={() => setOffen(false)} />
            <button className="knopf" onClick={() => setOffen(false)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
    </>
  )
}
