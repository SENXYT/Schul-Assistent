import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { tageBis } from '../lib/termine'
import TerminZeile from './TerminZeile'

// Karte auf der Startseite: was in den nächsten Tagen fällig ist (und was überfällig ist).

export default function TermineVorschau() {
  const daten = useLiveQuery(async () => ({
    termine: await db.termine.orderBy('datum').filter((t) => !t.erledigt).toArray(),
    faecher: await db.faecher.toArray(),
  }))
  if (!daten) return null

  const fachNachId = new Map(daten.faecher.map((f) => [f.id, f]))
  const bald = daten.termine.filter((t) => tageBis(t.datum) <= 7)
  const spaeter = daten.termine.length - bald.length

  return (
    <section className="karte">
      <h2>Als Nächstes</h2>
      {bald.length === 0 ? (
        <p className="leise">In den nächsten 7 Tagen steht nichts an.</p>
      ) : (
        <ul className="termin-liste">
          {bald.slice(0, 8).map((t) => (
            <TerminZeile key={t.id} termin={t} fach={fachNachId.get(t.fachId)} />
          ))}
        </ul>
      )}
      {(bald.length > 8 || spaeter > 0) && (
        <p className="leise klein">
          {bald.length > 8 && `${bald.length - 8} weitere diese Woche. `}
          {spaeter > 0 && `${spaeter} später.`}
        </p>
      )}
      <div className="knopfgruppe">
        <Link to="/termine" className="knopf link-knopf">
          Termine öffnen
        </Link>
      </div>
    </section>
  )
}
