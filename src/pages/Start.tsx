import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { plattformName } from '../lib/platform'
import JetztKarte from '../components/JetztKarte'
import NeueMitschrift from '../components/NeueMitschrift'
import SchnellFragen from '../components/SchnellFragen'
import TermineVorschau from '../components/TermineVorschau'

export default function Start() {
  // useLiveQuery: aktualisiert sich automatisch, wenn sich die Datenbank ändert
  const anzahl = useLiveQuery(async () => ({
    faecher: await db.faecher.count(),
    notizen: await db.notizen.count(),
    karten: await db.karten.count(),
  }))

  const tageszeit = new Date().getHours()
  const gruss = tageszeit < 11 ? 'Guten Morgen' : tageszeit < 18 ? 'Hallo' : 'Guten Abend'

  return (
    <div className="seite">
      <h1>{gruss}!</h1>
      <p className="leise">Dein Schul-Assistent ist bereit. Läuft gerade auf: {plattformName()}</p>

      <JetztKarte />

      <TermineVorschau />

      <div className="kacheln">
        <div className="kachel">
          <div className="kachel-zahl">{anzahl?.faecher ?? '–'}</div>
          <div>Fächer</div>
        </div>
        <div className="kachel">
          <div className="kachel-zahl">{anzahl?.notizen ?? '–'}</div>
          <div>Notizen</div>
        </div>
        <div className="kachel">
          <div className="kachel-zahl">{anzahl?.karten ?? '–'}</div>
          <div>Lernkarten</div>
        </div>
      </div>

      <section className="karte">
        <h2>Mitschreiben</h2>
        <p className="leise klein">Das Fach wird nach dem Stundenplan vorgeschlagen.</p>
        <NeueMitschrift />
      </section>

      <section className="karte">
        <h2>Frage stellen</h2>
        <p className="leise klein">Screenshot einer Aufgabe wählen und die KI fragen – erklärt oder als Tutor mit Hinweisen.</p>
        <SchnellFragen />
      </section>
    </div>
  )
}
