import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Fach } from '../db/db'
import { datumSchoen, notizTitel } from '../lib/notizen'
import { kartenAusNotiz, neueKarte, type KartenVorschlag } from '../lib/lernkarten'
import Markdown from './Markdown'

// Die KI schlägt aus einer Mitschrift Lernkarten vor. Man hakt an, welche man behalten will.

interface Props {
  faecher: Fach[] // nur genutzte Fächer
  startNotiz?: number // vorgewählte Mitschrift (z. B. vom Knopf in der Mitschrift)
}

export default function KartenAusMitschrift({ faecher, startNotiz }: Props) {
  const [notizId, setNotizId] = useState<number | null>(startNotiz ?? null)
  const [laedt, setLaedt] = useState(false)
  const [fehler, setFehler] = useState('')
  const [vorschlaege, setVorschlaege] = useState<KartenVorschlag[]>([])
  const [gewaehlt, setGewaehlt] = useState<boolean[]>([])
  const [meldung, setMeldung] = useState('')

  const fachIds = new Set(faecher.map((f) => f.id))
  // Die neuesten Mitschriften aus genutzten Fächern mit etwas Text
  const notizen = useLiveQuery(() => db.notizen.orderBy('erstelltAm').reverse().toArray())
  const auswahl = (notizen ?? []).filter((n) => fachIds.has(n.fachId) && n.text.trim().length >= 40)
  const notiz = notizen?.find((n) => n.id === notizId)
  const fach = faecher.find((f) => f.id === notiz?.fachId)

  async function erstellen() {
    if (!notiz) return
    setLaedt(true)
    setFehler('')
    setMeldung('')
    try {
      const v = await kartenAusNotiz(notiz, fach?.name ?? 'unbekannt')
      if (v.length === 0) throw new Error('Die KI hat keine Karten vorgeschlagen.')
      setVorschlaege(v)
      setGewaehlt(v.map(() => true))
    } catch (f) {
      setFehler((f as Error).message)
    } finally {
      setLaedt(false)
    }
  }

  async function speichern() {
    if (!notiz) return
    const behalten = vorschlaege.filter((_, i) => gewaehlt[i])
    for (const k of behalten) await neueKarte(notiz.fachId, k.vorderseite, k.rueckseite, notiz.id)
    setVorschlaege([])
    setMeldung(`${behalten.length} ${behalten.length === 1 ? 'Karte' : 'Karten'} gespeichert.`)
  }

  if (auswahl.length === 0) {
    return <p className="leise">Noch keine passende Mitschrift (mindestens ein paar Sätze in einem genutzten Fach).</p>
  }

  return (
    <div className="abschnitt">
      {vorschlaege.length === 0 && (
        <>
          <ul className="karten-liste">
            {auswahl.slice(0, notizId ? auswahl.length : 8).map((n) => {
              const f = faecher.find((x) => x.id === n.fachId)
              if (notizId && n.id !== notizId) return null
              return (
                <li key={n.id}>
                  <button
                    className="karten-zeile"
                    style={{ borderLeftColor: f?.farbe ?? 'var(--rand)' }}
                    onClick={() => setNotizId(n.id === notizId ? null : n.id!)}
                    aria-pressed={n.id === notizId}
                  >
                    <strong>{notizTitel(n)}</strong>
                    <span className="leise klein">
                      {f?.name} · {datumSchoen(n.datum)}
                      {n.id === notizId ? ' · gewählt (antippen für andere)' : ''}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="knopfgruppe" style={{ marginTop: 0 }}>
            <button className="knopf haupt" onClick={erstellen} disabled={!notiz || laedt}>
              {laedt ? 'Erstelle Karten …' : 'Karten erstellen lassen'}
            </button>
          </div>
          {!notiz && <p className="leise klein">Erst eine Mitschrift antippen.</p>}
          {laedt && <p className="leise" role="status">Die KI liest die Mitschrift und schreibt Karten …</p>}
        </>
      )}

      {fehler && <p className="meldung umbruch">Fehler: {fehler}</p>}

      {vorschlaege.length > 0 && (
        <>
          <p className="leise klein">Hake an, welche Karten du behalten willst. Ändern kannst du sie später in der Liste.</p>
          {vorschlaege.map((k, i) => (
            <label key={i} className="vorschlag">
              <input
                type="checkbox"
                className="haken"
                checked={gewaehlt[i]}
                onChange={(e) => setGewaehlt(gewaehlt.map((g, j) => (j === i ? e.target.checked : g)))}
              />
              <div>
                <Markdown text={'**' + k.vorderseite.replace(/\*\*/g, '') + '**'} />
                <Markdown text={k.rueckseite} />
              </div>
            </label>
          ))}
          <div className="knopfgruppe" style={{ marginTop: 0 }}>
            <button className="knopf haupt" onClick={speichern} disabled={!gewaehlt.some(Boolean)}>
              {gewaehlt.filter(Boolean).length} Karten speichern
            </button>
            <button className="knopf" onClick={() => setVorschlaege([])}>
              Verwerfen
            </button>
          </div>
        </>
      )}
      {meldung && <p className="meldung">{meldung}</p>}
    </div>
  )
}
