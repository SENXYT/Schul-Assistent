import { useState } from 'react'
import type { Fach, Karte } from '../db/db'
import { abstandText, bewerten, BEWERTUNG_TEXT, naechsterStand, type Bewertung } from '../lib/lernkarten'
import Markdown from './Markdown'

// Abfrage: Vorderseite zeigen, selbst überlegen, Antwort aufdecken, ehrlich bewerten.
// "Nochmal" schiebt die Karte ans Ende der Runde, sie kommt also heute noch einmal.

interface Props {
  karten: Karte[]
  faecher: Fach[]
  beenden: () => void
}

const KNOEPFE: Bewertung[] = ['nochmal', 'schwer', 'gut', 'leicht']

export default function KartenAbfrage({ karten, faecher, beenden }: Props) {
  const [stapel, setStapel] = useState<Karte[]>(karten)
  const [aufgedeckt, setAufgedeckt] = useState(false)
  const [geschafft, setGeschafft] = useState(0) // Karten, die für heute erledigt sind
  const [nochmalAnzahl, setNochmalAnzahl] = useState(0)

  const karte = stapel[0]
  const fach = faecher.find((f) => f.id === karte?.fachId)

  async function bewertungGeben(b: Bewertung) {
    if (!karte) return
    await bewerten(karte, b)
    setAufgedeckt(false)
    if (b === 'nochmal') {
      // mit neuem Stand hinten wieder einreihen
      setStapel([...stapel.slice(1), { ...karte, ...naechsterStand(karte, b) }])
      setNochmalAnzahl(nochmalAnzahl + 1)
    } else {
      setStapel(stapel.slice(1))
      setGeschafft(geschafft + 1)
    }
  }

  if (!karte) {
    return (
      <section className="karte">
        <h2>Geschafft</h2>
        <p>
          Für heute sind alle {geschafft} {geschafft === 1 ? 'Karte' : 'Karten'} erledigt
          {nochmalAnzahl > 0 ? `, ${nochmalAnzahl}-mal hast du eine Karte wiederholt` : ''}.
        </p>
        <div className="knopfgruppe">
          <button className="knopf haupt" onClick={beenden}>
            Zurück zur Übersicht
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="karte">
      <div className="kopfzeile">
        <h2 style={{ margin: 0 }}>Abfrage</h2>
        <span className="leise klein">
          {geschafft} erledigt · noch {stapel.length}
        </span>
      </div>

      <div className="lernkarte" style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)', marginTop: 12 }}>
        <div className="lernkarte-seite">{fach?.name ?? 'Ohne Fach'} · Frage</div>
        <Markdown text={karte.vorderseite} />
        {aufgedeckt && (
          <>
            <hr />
            <div className="lernkarte-seite">Antwort</div>
            <Markdown text={karte.rueckseite} />
          </>
        )}
      </div>

      {!aufgedeckt ? (
        <div className="knopfgruppe">
          <button className="knopf haupt" onClick={() => setAufgedeckt(true)}>
            Antwort zeigen
          </button>
          <button className="knopf" onClick={beenden}>
            Beenden
          </button>
        </div>
      ) : (
        <>
          <p className="leise klein">Wie gut wusstest du es?</p>
          <div className="bewertung">
            {KNOEPFE.map((b) => (
              <button key={b} className={`knopf ${b === 'gut' ? 'haupt' : ''}`} onClick={() => bewertungGeben(b)}>
                {BEWERTUNG_TEXT[b]}
                <span>{abstandText(karte, b)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
