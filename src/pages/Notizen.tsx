import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt } from '../db/db'
import { datumSchoen, heuteISO, leereNotizenLoeschen, neueNotiz, notizTitel } from '../lib/notizen'
import { fasseFachZusammen } from '../lib/zusammenfassung'
import NeueMitschrift from '../components/NeueMitschrift'
import Zusammenfassung from '../components/Zusammenfassung'

// Liste aller Mitschriften, neueste zuerst. Filter nach Fach und einfache Suche.

export default function Notizen() {
  const [parameter] = useSearchParams()
  // "#/notizen?fach=3" öffnet gleich gefiltert (z. B. vom Klausurplaner)
  const [fachFilter, setFachFilter] = useState<number | null>(Number(parameter.get('fach')) || null)
  const [suche, setSuche] = useState('')
  const navigate = useNavigate()

  // Beim Öffnen: angefangene, aber leere Mitschriften wegräumen
  useEffect(() => {
    leereNotizenLoeschen()
  }, [])

  const daten = useLiveQuery(async () => ({
    notizen: await db.notizen.orderBy('erstelltAm').reverse().toArray(),
    faecher: await db.faecher.orderBy('name').toArray(),
  }))
  if (!daten) return null

  const fachNachId = new Map(daten.faecher.map((f) => [f.id, f]))
  // Filter zeigt genutzte Fächer und alle Fächer, zu denen es schon Mitschriften gibt
  const mitNotizen = new Set(daten.notizen.map((n) => n.fachId))
  const filterFaecher = daten.faecher.filter((f) => wirdGenutzt(f) || mitNotizen.has(f.id!))

  const s = suche.trim().toLowerCase()
  const liste = daten.notizen
    .filter((n) => n.titel.trim() || n.text.trim())
    .filter((n) => fachFilter === null || n.fachId === fachFilter)
    .filter((n) => !s || n.titel.toLowerCase().includes(s) || n.text.toLowerCase().includes(s))
    // nach Datum der Stunde sortieren (neueste zuerst), bei gleichem Tag nach Anlage-Zeit
    .sort((a, b) => b.datum.localeCompare(a.datum) || b.erstelltAm - a.erstelltAm)

  return (
    <div className="seite">
      <h1>Notizen</h1>

      <section className="karte">
        <h2>Mitschreiben</h2>
        <p className="leise klein">Das Fach wird nach dem Stundenplan vorgeschlagen.</p>
        <NeueMitschrift />
      </section>

      <section className="karte">
        <h2>Deine Mitschriften</h2>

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

        <div className="feld" style={{ marginTop: 12 }}>
          <input
            type="search"
            placeholder="In Mitschriften suchen …"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            aria-label="Suchen"
          />
        </div>

        {liste.length === 0 ? (
          <p className="leise">{daten.notizen.length === 0 ? 'Noch keine Mitschriften.' : 'Nichts gefunden.'}</p>
        ) : (
          <ul className="notiz-liste">
            {liste.map((n) => {
              const fach = fachNachId.get(n.fachId)
              return (
                <li key={n.id}>
                  <Link to={`/notizen/${n.id}`} className="notiz-zeile" style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)' }}>
                    <span className="notiz-titel">{notizTitel(n)}</span>
                    <span className="leise klein">
                      {fach?.name ?? (n.fachId === 0 ? 'Ohne Fach' : 'Fach gelöscht')} · {datumSchoen(n.datum)}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {fachFilter !== null && (
        <section className="karte">
          <h2>Lernzettel {fachNachId.get(fachFilter)?.name}</h2>
          <p className="leise klein">
            Die KI fasst {liste.length === 1 ? 'die angezeigte Mitschrift' : `die ${liste.length} angezeigten Mitschriften`} zu einem
            Lernzettel zusammen. Mit der Suche oben kannst du die Auswahl eingrenzen (z. B. auf ein Thema).
          </p>
          <Zusammenfassung
            key={fachFilter}
            knopfText="Lernzettel erstellen"
            gesperrt={liste.length === 0 ? 'Keine Mitschriften ausgewählt.' : undefined}
            erstellen={() => fasseFachZusammen(liste.slice(0, 30), fachNachId.get(fachFilter)?.name ?? 'unbekannt')}
            aktionen={[
              {
                text: 'Als Mitschrift speichern',
                tun: async (z) => {
                  const id = await neueNotiz(fachFilter)
                  await db.notizen.update(id, { titel: `Lernzettel (${datumSchoen(heuteISO())})`, text: z.trim() })
                  navigate(`/notizen/${id}`)
                },
              },
            ]}
          />
        </section>
      )}
    </div>
  )
}
