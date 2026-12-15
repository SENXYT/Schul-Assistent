import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { datumSchoen } from '../lib/notizen'
import { alsISO } from '../lib/termine'

// Ausfälle, Vertretungen und Raumänderungen für heute und die nächsten Schultage
// (aus dem WebUntis-Abgleich der Android-App). Ohne Abgleich wird nichts angezeigt.

const ART = { entfall: 'Entfall', vertretung: 'Vertretung', geaendert: 'Änderung', normal: '' }

export default function PlanAenderungen() {
  const daten = useLiveQuery(async () => {
    const heute = new Date()
    const von = alsISO(heute)
    const bis = alsISO(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + 3))
    return {
      aenderungen: (await db.planStunden.where('datum').between(von, bis, true, true).toArray())
        .filter((p) => p.art !== 'normal')
        .sort((a, b) => (a.datum + a.beginn).localeCompare(b.datum + b.beginn)),
      faecher: await db.faecher.toArray(),
    }
  })
  if (!daten || daten.aenderungen.length === 0) return null

  return (
    <section className="karte">
      <h2>Vertretungsplan</h2>
      <ul className="termin-liste">
        {daten.aenderungen.map((p) => {
          const fach = daten.faecher.find((f) => f.id === p.fachId)
          return (
            <li key={p.id} className={`termin-zeile ohne-haken ${p.art === 'entfall' ? 'gedimmt' : ''}`} style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)' }}>
              <div className="termin-text">
                <div>
                  <strong>{ART[p.art]}: </strong>
                  <span className={p.art === 'entfall' ? 'durchgestrichen' : ''}>{fach?.name ?? p.fachText}</span>
                  {p.raum && ` · Raum ${p.raum}`}
                </div>
                <div className="leise klein">
                  {datumSchoen(p.datum)}, {p.beginn}–{p.ende} Uhr{p.info && ` · ${p.info}`}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
