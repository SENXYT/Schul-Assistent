import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { plattformName } from '../lib/platform'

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
      <h1>{gruss}! 👋</h1>
      <p className="leise">Dein Schul-Assistent ist bereit. Läuft gerade auf: {plattformName()}</p>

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

      <div className="karte">
        <h2>Als nächstes</h2>
        <p>KI-Anbieter und API-Schlüssel einrichten (Schritt 2), danach Fächer und Stundenplan anlegen (Schritt 3).</p>
      </div>
    </div>
  )
}
