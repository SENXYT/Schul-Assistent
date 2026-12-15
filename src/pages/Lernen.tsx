import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt, type Karte } from '../db/db'
import { faelligeKarten, faelligText } from '../lib/lernkarten'
import KartenAbfrage from '../components/KartenAbfrage'
import KarteFormular from '../components/KarteFormular'
import KartenAusMitschrift from '../components/KartenAusMitschrift'

// Lernen mit Lernkarten: fällige Karten abfragen, Karten anlegen, von der KI erstellen lassen.

export default function Lernen() {
  const [parameter] = useSearchParams()
  const startNotiz = Number(parameter.get('notiz')) || undefined

  const [abfrage, setAbfrage] = useState<Karte[] | null>(null) // läuft gerade eine Abfrage?
  // "#/lernen?fach=3" öffnet gleich gefiltert (z. B. vom Klausurplaner)
  const [fachFilter, setFachFilter] = useState<number | null>(Number(parameter.get('fach')) || null)
  const [neu, setNeu] = useState(false)
  const [bearbeiten, setBearbeiten] = useState<Karte | null>(null)
  const [suche, setSuche] = useState('')

  const daten = useLiveQuery(async () => ({
    karten: await db.karten.toArray(),
    faecher: await db.faecher.orderBy('name').toArray(),
  }))
  if (!daten) return null

  const genutzt = daten.faecher.filter(wirdGenutzt)
  // Filter zeigt genutzte Fächer und alle, zu denen es schon Karten gibt
  const mitKarten = new Set(daten.karten.map((k) => k.fachId))
  const filterFaecher = daten.faecher.filter((f) => wirdGenutzt(f) || mitKarten.has(f.id!))
  const fachNachId = new Map(daten.faecher.map((f) => [f.id, f]))

  const faellig = faelligeKarten(daten.karten)

  if (abfrage) {
    return (
      <div className="seite">
        <h1>Lernen</h1>
        <KartenAbfrage karten={abfrage} faecher={daten.faecher} beenden={() => setAbfrage(null)} />
      </div>
    )
  }

  const s = suche.trim().toLowerCase()
  const liste = daten.karten
    .filter((k) => fachFilter === null || k.fachId === fachFilter)
    .filter((k) => !s || `${k.vorderseite} ${k.rueckseite}`.toLowerCase().includes(s))
    .sort((a, b) => (b.erstelltAm ?? 0) - (a.erstelltAm ?? 0) || (b.id ?? 0) - (a.id ?? 0))

  // Fällige Karten pro Fach zählen
  const proFach = filterFaecher
    .map((f) => ({ fach: f, anzahl: faellig.filter((k) => k.fachId === f.id).length }))
    .filter((x) => x.anzahl > 0)

  return (
    <div className="seite">
      <h1>Lernen</h1>

      <section className="karte">
        <h2>Heute dran</h2>
        {daten.karten.length === 0 ? (
          <p className="leise">
            Noch keine Lernkarten. Lege unten selbst welche an oder lass die KI aus einer Mitschrift Karten erstellen.
          </p>
        ) : faellig.length === 0 ? (
          <p>Für heute ist alles gelernt. Die nächsten Karten kommen an einem der nächsten Tage wieder dran.</p>
        ) : (
          <>
            <p>
              {faellig.length} {faellig.length === 1 ? 'Karte ist' : 'Karten sind'} fällig.
            </p>
            <div className="knopfgruppe">
              <button className="knopf haupt" onClick={() => setAbfrage(faellig)}>
                Alle lernen ({faellig.length})
              </button>
              {proFach.length > 1 &&
                proFach.map(({ fach, anzahl }) => (
                  <button
                    key={fach.id}
                    className="knopf"
                    onClick={() => setAbfrage(faellig.filter((k) => k.fachId === fach.id))}
                  >
                    <span className="farbpunkt" style={{ background: fach.farbe, marginRight: 6 }} aria-hidden="true" />
                    {fach.name} ({anzahl})
                  </button>
                ))}
            </div>
          </>
        )}
        <p className="leise klein">
          Nach dem Aufdecken bewertest du dich selbst. Was du gut weißt, kommt erst nach immer längeren Abständen wieder
          (Karteikasten-Prinzip, Verfahren SM-2).
        </p>
      </section>

      <section className="karte">
        <h2>Karten aus Mitschrift</h2>
        <p className="leise klein">Die KI schlägt aus einer Mitschrift Lernkarten vor.</p>
        <KartenAusMitschrift key={startNotiz} faecher={genutzt} startNotiz={startNotiz} />
      </section>

      <section className="karte">
        <h2>Deine Karten ({daten.karten.length})</h2>

        {neu ? (
          <KarteFormular faecher={genutzt} startFach={fachFilter} fertig={() => setNeu(false)} />
        ) : (
          <div className="knopfgruppe" style={{ marginTop: 0 }}>
            <button className="knopf haupt" onClick={() => setNeu(true)} disabled={genutzt.length === 0}>
              Neue Karte
            </button>
            {fachFilter !== null && liste.length > 0 && (
              <button className="knopf" onClick={() => setAbfrage(liste)}>
                Alle {liste.length} Karten üben
              </button>
            )}
          </div>
        )}
        {genutzt.length === 0 && <p className="leise klein">Lege zuerst unter Fächer ein Fach an.</p>}

        {filterFaecher.length > 0 && (
          <div className="knopfgruppe">
            <button className={`knopf klein-knopf ${fachFilter === null ? 'aktiv' : ''}`} onClick={() => setFachFilter(null)}>
              Alle
            </button>
            {filterFaecher.map((f) => (
              <button
                key={f.id}
                className={`knopf klein-knopf ${fachFilter === f.id ? 'aktiv' : ''}`}
                onClick={() => setFachFilter(f.id!)}
              >
                <span className="farbpunkt" style={{ background: f.farbe, marginRight: 6 }} aria-hidden="true" />
                {f.name}
              </button>
            ))}
          </div>
        )}

        {daten.karten.length > 0 && (
          <div className="feld" style={{ marginTop: 12 }}>
            <input
              type="search"
              placeholder="In Karten suchen …"
              value={suche}
              onChange={(e) => setSuche(e.target.value)}
              aria-label="In Karten suchen"
            />
          </div>
        )}

        {liste.length > 0 && (
          <ul className="karten-liste" style={{ marginTop: 12 }}>
            {liste.map((k) =>
              bearbeiten?.id === k.id ? (
                <li key={k.id} className="lernkarte">
                  <KarteFormular
                    faecher={daten.faecher.filter((f) => wirdGenutzt(f) || f.id === k.fachId)}
                    karte={k}
                    fertig={() => setBearbeiten(null)}
                  />
                </li>
              ) : (
                <li key={k.id}>
                  <button
                    className="karten-zeile"
                    style={{ borderLeftColor: fachNachId.get(k.fachId)?.farbe ?? 'var(--rand)' }}
                    onClick={() => setBearbeiten(k)}
                  >
                    <span>{k.vorderseite}</span>
                    <span className="leise klein">
                      {fachNachId.get(k.fachId)?.name ?? 'Fach gelöscht'} · {faelligText(k)}
                    </span>
                  </button>
                </li>
              ),
            )}
          </ul>
        )}
        {daten.karten.length > 0 && liste.length === 0 && <p className="leise">Nichts gefunden.</p>}
      </section>
    </div>
  )
}
