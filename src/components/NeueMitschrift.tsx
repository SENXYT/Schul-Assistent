import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt } from '../db/db'
import { passendesFach, useJetzt } from '../lib/stundenplan'
import { neueNotiz } from '../lib/notizen'

// Knopf "Neue Mitschrift": nimmt automatisch das Fach, das laut Stundenplan gerade dran ist.
// Passt keins, öffnet sich eine Auswahl (nur Fächer, die in der App genutzt werden).

export default function NeueMitschrift() {
  const navigate = useNavigate()
  const { info, jetzt } = useJetzt()
  const faecher = useLiveQuery(() => db.faecher.orderBy('name').toArray())
  const [waehlen, setWaehlen] = useState(false)

  const genutzt = (faecher ?? []).filter(wirdGenutzt)
  const vorschlag = info ? passendesFach(info, jetzt) : undefined

  async function anlegen(fachId: number) {
    const id = await neueNotiz(fachId)
    navigate(`/notizen/${id}`)
  }

  if (faecher && genutzt.length === 0) {
    return <p className="leise">Lege zuerst unter „Fächer“ deine Fächer an, dann kannst du mitschreiben.</p>
  }

  // Heutige Fächer zuerst anbieten, dann den Rest
  const heuteIds = new Set(info?.heute.map((e) => e.fach.id))
  const sortiert = [...genutzt].sort((a, b) => Number(heuteIds.has(b.id)) - Number(heuteIds.has(a.id)))

  return (
    <>
      <div className="knopfgruppe">
        {vorschlag?.id !== undefined ? (
          <>
            <button className="knopf haupt" onClick={() => anlegen(vorschlag.id!)}>
              Mitschrift {vorschlag.name}
            </button>
            <button className="knopf" onClick={() => setWaehlen(true)}>
              Anderes Fach
            </button>
          </>
        ) : (
          <button className="knopf haupt" onClick={() => setWaehlen(true)}>
            Neue Mitschrift
          </button>
        )}
      </div>

      {waehlen && (
        <div className="blatt-hintergrund" onClick={() => setWaehlen(false)}>
          <div className="blatt" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Für welches Fach?</h2>
            <div className="fach-wahl">
              {sortiert.map((f) => (
                <button
                  key={f.id}
                  className="fach-knopf"
                  style={{ borderLeftColor: f.farbe }}
                  onClick={() => anlegen(f.id!)}
                >
                  {f.name}
                  {heuteIds.has(f.id) && <span className="leise klein"> · heute</span>}
                </button>
              ))}
            </div>
            <div className="knopfgruppe">
              {/* Fach 0 = noch ohne Fach: Beim Verlassen der Mitschrift ordnet die KI es nach dem Inhalt zu */}
              <button className="knopf" onClick={() => anlegen(0)}>
                Ohne Fach (KI erkennt es)
              </button>
              <button className="knopf" onClick={() => setWaehlen(false)}>
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
