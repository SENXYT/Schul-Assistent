import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { datumSchoen } from '../lib/notizen'
import { artName, wannText } from '../lib/termine'

// Kurze Bestätigung: Was wurde automatisch eingetragen (aus Mitschriften oder WebUntis)?
// Jeder Eintrag lässt sich bestätigen, ändern oder löschen.
// notizId: nur Einträge aus dieser Mitschrift zeigen (dann auch schon bestätigte).

interface Props {
  notizId?: number
}

export default function AutoEintraege({ notizId }: Props) {
  const navigate = useNavigate()
  const daten = useLiveQuery(async () => ({
    termine:
      notizId !== undefined
        ? await db.termine.where('notizId').equals(notizId).toArray()
        : (await db.termine.toArray()).filter((t) => t.pruefen),
    faecher: await db.faecher.toArray(),
  }), [notizId])
  if (!daten || daten.termine.length === 0) return null

  const fachName = (id?: number) => daten.faecher.find((f) => f.id === id)?.name ?? 'Ohne Fach'
  const offen = daten.termine.filter((t) => t.pruefen)
  const sortiert = [...daten.termine].sort((a, b) => a.datum.localeCompare(b.datum))

  return (
    <section className="karte">
      <h2>{notizId !== undefined ? 'Daraus eingetragen' : 'Automatisch eingetragen'}</h2>
      <p className="leise klein">
        {notizId !== undefined
          ? 'Diese Einträge wurden aus der Mitschrift erkannt und stehen unter Termine.'
          : 'Neu aus Mitschriften oder WebUntis. Bitte kurz prüfen.'}
      </p>
      <ul className="termin-liste">
        {sortiert.map((t) => (
          <li key={t.id} className={`termin-zeile ohne-haken auto-zeile ${t.erledigt ? "gedimmt" : ""}`} style={{ borderLeftColor: daten.faecher.find((f) => f.id === t.fachId)?.farbe ?? 'var(--rand)' }}>
            <div className="termin-text">
              <div>
                <strong>{artName(t.art)}: </strong>
                {t.titel}
              </div>
              {t.notiz && <div className="klein umbruch">{t.notiz}</div>}
              <div className="leise klein">
                {fachName(t.fachId)} · {datumSchoen(t.datum)} · {wannText(t.datum)} · {t.quelle === 'untis' ? 'aus WebUntis' : 'aus Mitschrift'}
              </div>
            </div>
            <div className="knopfgruppe" style={{ marginTop: 0 }}>
              {t.pruefen && (
                <button className="knopf klein-knopf" onClick={() => db.termine.update(t.id!, { pruefen: false })}>
                  Passt
                </button>
              )}
              <button className="knopf klein-knopf" onClick={() => navigate(`/termine?id=${t.id}`)}>
                Ändern
              </button>
              <button
                className="knopf klein-knopf gefahr"
                onClick={() => confirm(`„${t.titel}“ löschen?`) && db.termine.delete(t.id!)}
              >
                Löschen
              </button>
            </div>
          </li>
        ))}
      </ul>
      {offen.length > 1 && (
        <div className="knopfgruppe">
          <button className="knopf" onClick={() => db.termine.bulkUpdate(offen.map((t) => ({ key: t.id!, changes: { pruefen: false } })))}>
            Alle passen
          </button>
        </div>
      )}
    </section>
  )
}
