import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { heuteDran, kommendeKlausuren } from '../lib/klausuren'
import { wannText } from '../lib/termine'

// Karte auf der Startseite: Klausuren der nächsten 3 Wochen und was heute laut Lernplan dran ist.

export default function LernplanHeute() {
  const daten = useLiveQuery(async () => ({
    klausuren: kommendeKlausuren(await db.termine.where('art').equals('klausur').toArray()),
    faecher: await db.faecher.toArray(),
  }))
  if (!daten) return null
  const bald = daten.klausuren.filter((k) => k.datum <= new Date(Date.now() + 21 * 86400000).toLocaleDateString('sv'))
  if (bald.length === 0) return null
  const fachNachId = new Map(daten.faecher.map((f) => [f.id, f]))

  return (
    <section className="karte">
      <h2>Klausuren</h2>
      {bald.map((k) => {
        const fach = fachNachId.get(k.fachId)
        const dran = heuteDran(k.lernplan)
        return (
          <div key={k.id} className="termin-zeile ohne-haken" style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)', display: 'block', marginBottom: 8 }}>
            <div>
              <strong>{fach?.name ?? 'Ohne Fach'}</strong> – {wannText(k.datum)}
              {k.titel ? <span className="leise"> · {k.titel}</span> : null}
            </div>
            {!k.lernplan?.length ? (
              <div className="leise klein">Noch kein Lernplan.</div>
            ) : dran.length === 0 ? (
              <div className="leise klein">Für heute ist alles erledigt.</div>
            ) : (
              <ul className="lernplan-heute">
                {dran.map(({ schritt, index }) => (
                  <li key={index}>
                    <label className="schalter">
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() =>
                          db.termine.update(k.id!, {
                            lernplan: k.lernplan!.map((s, i) => (i === index ? { ...s, erledigt: true } : s)),
                          })
                        }
                      />
                      {schritt.text}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <Link to={`/klausuren/${k.id}`} className="knopf klein-knopf link-knopf" style={{ marginTop: 6 }}>
              Lernplan öffnen
            </Link>
          </div>
        )
      })}
    </section>
  )
}
