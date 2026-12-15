import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt, type Fach, type Termin } from '../db/db'
import { datumSchoen, heuteISO } from '../lib/notizen'
import { alsISO, tageBis, wannText } from '../lib/termine'
import { fortschritt, kommendeKlausuren } from '../lib/klausuren'

// Seite "Klausuren": alle Klausuren mit Countdown und Lernfortschritt, neue Klausur anlegen.

export default function Klausuren() {
  const [neu, setNeu] = useState(false)
  const [alteZeigen, setAlteZeigen] = useState(false)

  const daten = useLiveQuery(async () => ({
    klausuren: await db.termine.where('art').equals('klausur').toArray(),
    faecher: await db.faecher.orderBy('name').toArray(),
  }))
  if (!daten) return null

  const fachNachId = new Map(daten.faecher.map((f) => [f.id, f]))
  const kommend = kommendeKlausuren(daten.klausuren)
  const vorbei = daten.klausuren
    .filter((k) => !kommend.includes(k))
    .sort((a, b) => b.datum.localeCompare(a.datum))

  return (
    <div className="seite">
      <h1>Klausuren</h1>

      {neu ? (
        <NeueKlausur faecher={daten.faecher} fertig={() => setNeu(false)} />
      ) : (
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          <button className="knopf haupt" onClick={() => setNeu(true)}>
            Neue Klausur
          </button>
        </div>
      )}

      <section className="karte">
        <h2>Anstehend</h2>
        {kommend.length === 0 ? (
          <p className="leise">
            Keine Klausur eingetragen. Lege eine an – die App erstellt dir dann einen Lernplan bis zum Klausurtag.
          </p>
        ) : (
          <ul className="termin-liste">
            {kommend.map((k) => (
              <KlausurZeile key={k.id} klausur={k} fach={fachNachId.get(k.fachId)} />
            ))}
          </ul>
        )}
      </section>

      {vorbei.length > 0 && (
        <section className="karte">
          <h2>Vorbei ({vorbei.length})</h2>
          <div className="knopfgruppe">
            <button className="knopf" onClick={() => setAlteZeigen(!alteZeigen)}>
              {alteZeigen ? 'Ausblenden' : 'Anzeigen'}
            </button>
          </div>
          {alteZeigen && (
            <ul className="termin-liste">
              {vorbei.map((k) => (
                <KlausurZeile key={k.id} klausur={k} fach={fachNachId.get(k.fachId)} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

// Eine Zeile: Fach, Thema, Datum, Countdown, Fortschritt des Lernplans
function KlausurZeile({ klausur: k, fach }: { klausur: Termin; fach?: Fach }) {
  const { fertig, gesamt } = fortschritt(k.lernplan)
  const tage = tageBis(k.datum)
  return (
    <li className="termin-zeile ohne-haken" style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)' }}>
      <div className="termin-text">
        <div>
          <strong>{fach?.name ?? 'Ohne Fach'}</strong>
          {k.titel ? ` – ${k.titel}` : ''}
        </div>
        <div className="leise klein">
          {datumSchoen(k.datum)}
          {tage >= 0 && !k.erledigt && <span className={tage <= 3 ? 'warnung' : ''}> · {wannText(k.datum)}</span>}
          {' · '}
          {gesamt ? `Lernplan: ${fertig} von ${gesamt} erledigt` : 'noch kein Lernplan'}
        </div>
      </div>
      <Link to={`/klausuren/${k.id}`} className="knopf klein-knopf link-knopf">
        Öffnen
      </Link>
    </li>
  )
}

// Formular für eine neue Klausur
function NeueKlausur({ faecher, fertig }: { faecher: Fach[]; fertig: () => void }) {
  const navigate = useNavigate()
  const auswahl = faecher.filter(wirdGenutzt)
  const [fachId, setFachId] = useState<number | undefined>(undefined)
  const [titel, setTitel] = useState('')
  const [datum, setDatum] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 14)
    return alsISO(d)
  })
  const [themen, setThemen] = useState('')
  const [fehler, setFehler] = useState('')

  async function speichern() {
    if (fachId === undefined) return setFehler('Bitte wähle ein Fach.')
    if (!datum) return setFehler('Bitte wähle ein Datum.')
    const id = await db.termine.add({
      art: 'klausur',
      fachId,
      titel: titel.trim(),
      datum,
      themen: themen.trim() || undefined,
      erledigt: false,
      erstelltAm: Date.now(),
    })
    fertig()
    navigate(`/klausuren/${id}`)
  }

  return (
    <section className="karte">
      <h2>Neue Klausur</h2>
      <div className="abschnitt">
        {auswahl.length === 0 && <p className="leise">Lege zuerst unter Fächer ein Fach an.</p>}
        <div className="knopfgruppe" style={{ marginTop: 0 }} role="group" aria-label="Fach">
          {auswahl.map((f) => (
            <button key={f.id} className={`knopf klein-knopf ${fachId === f.id ? 'aktiv' : ''}`} onClick={() => setFachId(f.id)}>
              <span className="farbpunkt" style={{ background: f.farbe, marginRight: 6 }} aria-hidden="true" />
              {f.name}
            </button>
          ))}
        </div>
        <label className="feld">
          Datum der Klausur
          <input type="date" value={datum} min={heuteISO()} onChange={(e) => setDatum(e.target.value)} className="datum-feld" />
        </label>
        <input
          type="text"
          placeholder="Thema der Klausur (freiwillig), z. B. Analysis: Ableitungen"
          value={titel}
          onChange={(e) => setTitel(e.target.value)}
          aria-label="Thema"
        />
        <label className="feld">
          Themen <span className="leise klein">(eins pro Zeile – kann auch später ergänzt werden)</span>
          <textarea rows={4} value={themen} onChange={(e) => setThemen(e.target.value)} placeholder={'Kettenregel\nKurvendiskussion\nExtremwertaufgaben'} />
        </label>
        {fehler && <p className="meldung">Fehler: {fehler}</p>}
        <div className="knopfgruppe">
          <button className="knopf haupt" onClick={speichern}>
            Speichern
          </button>
          <button className="knopf" onClick={fertig}>
            Abbrechen
          </button>
        </div>
      </div>
    </section>
  )
}
