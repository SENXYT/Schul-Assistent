import { useState } from 'react'
import Markdown from './Markdown'

// Knopf "Zusammenfassen" + Anzeige des Ergebnisses mit Knöpfen zum Speichern.
// Was genau zusammengefasst wird und wohin gespeichert wird, bestimmt die Seite, die das hier benutzt.

interface Aktion {
  text: string
  tun: (zusammenfassung: string) => void | Promise<void>
}

interface Props {
  knopfText: string
  erstellen: () => Promise<string>
  aktionen: Aktion[]
  gesperrt?: string // Grund, warum es gerade nicht geht (z. B. "Noch kein Text.")
}

export default function Zusammenfassung({ knopfText, erstellen, aktionen, gesperrt }: Props) {
  const [laedt, setLaedt] = useState(false)
  const [fehler, setFehler] = useState('')
  const [ergebnis, setErgebnis] = useState('')

  async function los() {
    setLaedt(true)
    setFehler('')
    try {
      setErgebnis(await erstellen())
    } catch (f) {
      setFehler((f as Error).message)
    } finally {
      setLaedt(false)
    }
  }

  return (
    <div className="abschnitt">
      {!ergebnis && (
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          <button className="knopf" onClick={los} disabled={laedt || Boolean(gesperrt)}>
            {laedt ? 'Fasse zusammen …' : knopfText}
          </button>
        </div>
      )}
      {gesperrt && !ergebnis && <p className="leise klein">{gesperrt}</p>}
      {laedt && <p className="leise" role="status">Die KI liest und fasst zusammen …</p>}
      {fehler && <p className="meldung umbruch">Fehler: {fehler}</p>}

      {ergebnis && (
        <>
          <div className="nachricht ki">
            <Markdown text={ergebnis} />
          </div>
          <div className="knopfgruppe" style={{ marginTop: 0 }}>
            {aktionen.map((a) => (
              <button
                key={a.text}
                className="knopf"
                onClick={async () => {
                  await a.tun(ergebnis)
                  setErgebnis('')
                }}
              >
                {a.text}
              </button>
            ))}
            <button className="knopf" onClick={() => setErgebnis('')}>
              Verwerfen
            </button>
          </div>
        </>
      )}
    </div>
  )
}
