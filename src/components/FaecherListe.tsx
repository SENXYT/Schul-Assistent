import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt, type Fach } from '../db/db'
import { FACH_FARBEN } from '../lib/farben'

// Liste aller Fächer: anlegen, ändern, löschen

const LEER: Fach = { name: '', farbe: FACH_FARBEN[0], kurs: 'GK', nutzen: true }

export default function FaecherListe() {
  const faecher = useLiveQuery(() => db.faecher.orderBy('name').toArray())
  // Das Fach, das gerade im Formular bearbeitet wird (null = Formular zu)
  const [entwurf, setEntwurf] = useState<Fach | null>(null)

  function neu() {
    // Nimm eine Farbe, die noch nicht vergeben ist
    const benutzt = new Set(faecher?.map((f) => f.farbe))
    setEntwurf({ ...LEER, farbe: FACH_FARBEN.find((f) => !benutzt.has(f)) ?? FACH_FARBEN[0] })
  }

  async function speichern() {
    if (!entwurf) return
    const name = entwurf.name.trim()
    if (!name) return alert('Bitte gib einen Namen ein.')
    const doppelt = faecher?.some((f) => f.id !== entwurf.id && f.name.toLowerCase() === name.toLowerCase())
    if (doppelt) return alert(`Das Fach „${name}“ gibt es schon.`)
    await db.faecher.put({ ...entwurf, name })
    setEntwurf(null)
  }

  async function loeschen(fach: Fach) {
    const id = fach.id!
    const [notizen, karten, stunden] = await Promise.all([
      db.notizen.where('fachId').equals(id).count(),
      db.karten.where('fachId').equals(id).count(),
      db.stunden.where('fachId').equals(id).count(),
    ])
    let frage = `Fach „${fach.name}“ wirklich löschen?`
    if (notizen + karten + stunden > 0) {
      frage += `\n\nDabei werden auch gelöscht: ${notizen} Notizen, ${karten} Lernkarten und ${stunden} Stunden im Stundenplan.`
    }
    if (!confirm(frage)) return

    // Alles zusammen löschen. Termine bleiben, verlieren aber die Fach-Zuordnung.
    await db.transaction('rw', [db.faecher, db.notizen, db.karten, db.stunden, db.termine], async () => {
      await db.notizen.where('fachId').equals(id).delete()
      await db.karten.where('fachId').equals(id).delete()
      await db.stunden.where('fachId').equals(id).delete()
      await db.termine.where('fachId').equals(id).modify({ fachId: undefined })
      await db.faecher.delete(id)
    })
    setEntwurf(null)
  }

  return (
    <section className="karte">
      <h2>Meine Fächer</h2>

      {faecher?.length === 0 && <p className="leise">Noch keine Fächer. Lege zuerst deine Fächer an.</p>}

      <ul className="fach-liste">
        {faecher?.map((f) => (
          <li key={f.id}>
            <button className={wirdGenutzt(f) ? 'fach-zeile' : 'fach-zeile gedimmt'} onClick={() => setEntwurf({ ...f })}>
              <span className="farbpunkt" style={{ background: f.farbe }} aria-hidden="true" />
              <span className="fach-name">
                {f.name}
                {!wirdGenutzt(f) && <span className="leise klein"> · nicht in der App</span>}
              </span>
              <span className="kurs-marke">{f.kurs}</span>
              <span className="leise klein">ändern</span>
            </button>
          </li>
        ))}
      </ul>

      {!entwurf && (
        <div className="knopfgruppe">
          <button className="knopf haupt" onClick={neu}>
            Fach hinzufügen
          </button>
        </div>
      )}

      {entwurf && (
        <div className="fach-formular">
          <h3>{entwurf.id ? 'Fach bearbeiten' : 'Neues Fach'}</h3>
          <label className="feld">
            Name
            <input
              value={entwurf.name}
              placeholder="z. B. Mathematik"
              autoFocus
              onChange={(e) => setEntwurf({ ...entwurf, name: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && speichern()}
            />
          </label>

          <div className="feld">
            Kurs
            <div className="knopfgruppe" role="radiogroup" aria-label="Kursart">
              {(['GK', 'LK'] as const).map((k) => (
                <button
                  key={k}
                  role="radio"
                  aria-checked={entwurf.kurs === k}
                  className={entwurf.kurs === k ? 'knopf aktiv' : 'knopf'}
                  onClick={() => setEntwurf({ ...entwurf, kurs: k })}
                >
                  {k === 'GK' ? 'Grundkurs (GK)' : 'Leistungskurs (LK)'}
                </button>
              ))}
            </div>
          </div>

          <label className="schalter">
            <input
              type="checkbox"
              className="haken"
              checked={wirdGenutzt(entwurf)}
              onChange={(e) => setEntwurf({ ...entwurf, nutzen: e.target.checked })}
            />
            Für dieses Fach die App nutzen
          </label>
          <p className="leise klein">
            Ohne Haken bleibt das Fach im Stundenplan, wird aber bei Mitschriften, Lernkarten usw. nicht angeboten.
          </p>

          <div className="feld">
            Farbe
            <div className="farbwahl" role="radiogroup" aria-label="Farbe">
              {FACH_FARBEN.map((farbe) => (
                <button
                  key={farbe}
                  role="radio"
                  aria-checked={entwurf.farbe === farbe}
                  aria-label={farbe}
                  className={entwurf.farbe === farbe ? 'farbfeld gewaehlt' : 'farbfeld'}
                  style={{ background: farbe }}
                  onClick={() => setEntwurf({ ...entwurf, farbe })}
                />
              ))}
            </div>
          </div>

          <div className="knopfgruppe">
            <button className="knopf haupt" onClick={speichern}>
              Speichern
            </button>
            <button className="knopf" onClick={() => setEntwurf(null)}>
              Abbrechen
            </button>
            {entwurf.id && (
              <button className="knopf gefahr" onClick={() => loeschen(entwurf)}>
                Löschen
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
