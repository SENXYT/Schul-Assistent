import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { plattformName } from '../lib/platform'
import { faelligeKarten } from '../lib/lernkarten'
import JetztKarte from '../components/JetztKarte'
import NeueMitschrift from '../components/NeueMitschrift'
import SchnellFragen from '../components/SchnellFragen'
import TermineVorschau from '../components/TermineVorschau'
import LernplanHeute from '../components/LernplanHeute'
import PlanAenderungen from '../components/PlanAenderungen'
import UntisHinweis from '../components/UntisHinweis'
import AutoEintraege from '../components/AutoEintraege'
import Berechtigungen, { EINSTELLUNG_GEFRAGT, nochOffen } from '../components/Berechtigungen'

export default function Start() {
  // useLiveQuery: aktualisiert sich automatisch, wenn sich die Datenbank ändert
  const anzahl = useLiveQuery(async () => ({
    faecher: await db.faecher.count(),
    notizen: await db.notizen.count(),
    karten: await db.karten.count(),
    faellig: faelligeKarten(await db.karten.toArray()).length,
  }))

  // Beim ersten Start nach den Berechtigungen fragen (bis erledigt oder "Später" getippt)
  const berechtigungenFragen = useLiveQuery(() => nochOffen(), [])
  const spaeter = () => db.einstellungen.put({ schluessel: EINSTELLUNG_GEFRAGT, wert: true })

  const tageszeit = new Date().getHours()
  const gruss = tageszeit < 11 ? 'Guten Morgen' : tageszeit < 18 ? 'Hallo' : 'Guten Abend'

  return (
    <div className="seite">
      <h1>{gruss}!</h1>
      <p className="leise">Dein Schul-Assistent ist bereit. Läuft gerade auf: {plattformName()}</p>

      {berechtigungenFragen && (
        <section className="karte">
          <h2>Einrichtung</h2>
          <p>Damit alles klappt, braucht die App ein paar Erlaubnisse. Tippe auf „Alle erlauben“ und bestätige die Fenster.</p>
          <Berechtigungen fertig={spaeter} />
          <div className="knopfgruppe">
            <button className="knopf" onClick={spaeter}>
              Später (geht auch unter Einstellungen)
            </button>
          </div>
        </section>
      )}

      <UntisHinweis />

      <JetztKarte />

      <PlanAenderungen />

      <AutoEintraege />

      <TermineVorschau />

      <LernplanHeute />

      {(anzahl?.faellig ?? 0) > 0 && (
        <section className="karte">
          <h2>Lernkarten</h2>
          <p>
            Heute {anzahl!.faellig === 1 ? 'ist 1 Karte' : `sind ${anzahl!.faellig} Karten`} zum Wiederholen dran.
          </p>
          <div className="knopfgruppe">
            <Link to="/lernen" className="knopf haupt" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
              Jetzt lernen
            </Link>
          </div>
        </section>
      )}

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
