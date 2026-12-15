import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt, type Fach, type PlanStunde, type Stunde, type Termin } from '../db/db'
import { heuteISO } from '../lib/notizen'
import { passendesFach, useJetzt } from '../lib/stundenplan'
import { alsISO, ARTEN, GRUPPEN, gruppeVon, naechsteStunde } from '../lib/termine'
import TerminZeile from '../components/TerminZeile'
import AutoEintraege from '../components/AutoEintraege'

// Seite "Termine": Hausaufgaben, Klausuren und sonstige Termine eintragen und abhaken.

// Was im Formular steht (neu oder beim Ändern)
interface Entwurf {
  id?: number
  art: Termin['art']
  fachId?: number
  titel: string
  notiz: string
  datum: string
}

const tagePlus = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return alsISO(d)
}

export default function Termine() {
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const [erledigteZeigen, setErledigteZeigen] = useState(false)
  const { info, jetzt } = useJetzt()

  const daten = useLiveQuery(async () => ({
    termine: await db.termine.orderBy('datum').toArray(),
    faecher: await db.faecher.orderBy('name').toArray(),
    stunden: await db.stunden.toArray(),
    plan: await db.planStunden.toArray(), // echter Plan aus WebUntis (nur Android-App)
  }))

  // "#/termine?id=5" öffnet gleich das Formular zum Ändern (z. B. von "Automatisch eingetragen")
  const [parameter, setParameter] = useSearchParams()
  const oeffnen = Number(parameter.get('id'))
  useEffect(() => {
    if (!oeffnen) return
    db.termine.get(oeffnen).then((t) => {
      if (t) bearbeiten(t)
      setParameter({}, { replace: true })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oeffnen])

  if (!daten) return null

  const fachNachId = new Map(daten.faecher.map((f) => [f.id, f]))
  const offen = daten.termine.filter((t) => !t.erledigt)
  const erledigt = daten.termine.filter((t) => t.erledigt).reverse() // zuletzt fällige zuerst

  // Neuer Eintrag: Fach der laufenden (oder gerade beendeten) Stunde vorschlagen,
  // Datum = nächste Stunde in diesem Fach (typisch für Hausaufgaben)
  function neu() {
    const fach = info ? passendesFach(info, jetzt) : undefined
    const datum = (fach?.id !== undefined && naechsteStunde(fach.id, daten!.stunden, new Date(), daten!.plan)) || tagePlus(1)
    setEntwurf({ art: 'hausaufgabe', fachId: fach?.id, titel: '', notiz: '', datum })
  }

  return (
    <div className="seite">
      <h1>Termine</h1>

      {!entwurf ? (
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          <button className="knopf haupt" onClick={neu}>
            Neuer Eintrag
          </button>
        </div>
      ) : (
        <Formular entwurf={entwurf} setEntwurf={setEntwurf} faecher={daten.faecher} stunden={daten.stunden} plan={daten.plan} />
      )}

      <AutoEintraege />

      <section className="karte">
        <h2>Offen</h2>
        {offen.length === 0 && <p className="leise">Nichts offen. Gut gemacht.</p>}
        {GRUPPEN.map((g) => {
          const liste = offen.filter((t) => gruppeVon(t.datum) === g.id)
          if (liste.length === 0) return null
          return (
            <div key={g.id}>
              <h3 className={`termin-gruppe ${g.id === 'ueberfaellig' ? 'warnung' : ''}`}>{g.name}</h3>
              <ul className="termin-liste">
                {liste.map((t) => (
                  <TerminZeile key={t.id} termin={t} fach={fachNachId.get(t.fachId)} aendern={bearbeiten} />
                ))}
              </ul>
            </div>
          )
        })}
      </section>

      {erledigt.length > 0 && (
        <section className="karte">
          <h2>Erledigt ({erledigt.length})</h2>
          <div className="knopfgruppe">
            <button className="knopf" onClick={() => setErledigteZeigen(!erledigteZeigen)}>
              {erledigteZeigen ? 'Ausblenden' : 'Anzeigen'}
            </button>
            {erledigteZeigen && (
              <button
                className="knopf gefahr"
                onClick={async () => {
                  if (confirm(`Alle ${erledigt.length} erledigten Einträge löschen?`)) {
                    await db.termine.bulkDelete(erledigt.map((t) => t.id!))
                  }
                }}
              >
                Erledigte löschen
              </button>
            )}
          </div>
          {erledigteZeigen && (
            <ul className="termin-liste">
              {erledigt.map((t) => (
                <TerminZeile key={t.id} termin={t} fach={fachNachId.get(t.fachId)} aendern={bearbeiten} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )

  function bearbeiten(t: Termin) {
    setEntwurf({ id: t.id, art: t.art, fachId: t.fachId, titel: t.titel, notiz: t.notiz ?? '', datum: t.datum })
    // Wer einen automatischen Eintrag ändert, hat ihn gesehen
    if (t.pruefen && t.id !== undefined) db.termine.update(t.id, { pruefen: false })
    document.querySelector('.inhalt')?.scrollTo({ top: 0 })
  }
}

// ---------- Formular zum Anlegen und Ändern ----------

interface FormularProps {
  entwurf: Entwurf
  setEntwurf: (e: Entwurf | null) => void
  faecher: Fach[]
  stunden: Stunde[]
  plan: PlanStunde[]
}

function Formular({ entwurf: e, setEntwurf, faecher, stunden, plan }: FormularProps) {
  const [fehler, setFehler] = useState('')
  const aendern = (felder: Partial<Entwurf>) => setEntwurf({ ...e, ...felder })
  // Nur genutzte Fächer anbieten (und das schon gewählte, falls es nicht mehr genutzt wird)
  const auswahl = faecher.filter((f) => wirdGenutzt(f) || f.id === e.fachId)
  const naechste = e.fachId !== undefined ? naechsteStunde(e.fachId, stunden, new Date(), plan) : undefined

  async function speichern() {
    if (!e.titel.trim()) return setFehler('Bitte trage ein, was zu tun ist.')
    if (!e.datum) return setFehler('Bitte wähle ein Datum.')
    const felder = { art: e.art, fachId: e.fachId, titel: e.titel.trim(), notiz: e.notiz.trim() || undefined, datum: e.datum }
    if (e.id !== undefined) await db.termine.update(e.id, felder)
    else await db.termine.add({ ...felder, erledigt: false, erstelltAm: Date.now() })
    setEntwurf(null)
  }

  async function loeschen() {
    if (e.id === undefined || !confirm('Diesen Eintrag löschen?')) return
    await db.termine.delete(e.id)
    setEntwurf(null)
  }

  return (
    <section className="karte">
      <h2>{e.id !== undefined ? 'Eintrag ändern' : 'Neuer Eintrag'}</h2>
      <div className="abschnitt">
        <div className="knopfgruppe" style={{ marginTop: 0 }} role="group" aria-label="Art">
          {ARTEN.map((a) => (
            <button key={a.id} className={`knopf ${e.art === a.id ? 'aktiv' : ''}`} onClick={() => aendern({ art: a.id })}>
              {a.name}
            </button>
          ))}
        </div>

        <div className="knopfgruppe" role="group" aria-label="Fach">
          {auswahl.map((f) => (
            <button
              key={f.id}
              className={`knopf klein-knopf ${e.fachId === f.id ? 'aktiv' : ''}`}
              onClick={() => {
                // Beim Fachwechsel einer Hausaufgabe gleich die nächste Stunde als Datum nehmen
                const datum = e.art === 'hausaufgabe' && e.id === undefined ? naechsteStunde(f.id!, stunden, new Date(), plan) : undefined
                aendern({ fachId: f.id, ...(datum ? { datum } : {}) })
              }}
            >
              <span className="farbpunkt" style={{ background: f.farbe, marginRight: 6 }} aria-hidden="true" />
              {f.name}
            </button>
          ))}
          <button className={`knopf klein-knopf ${e.fachId === undefined ? 'aktiv' : ''}`} onClick={() => aendern({ fachId: undefined })}>
            Ohne Fach
          </button>
        </div>

        <input
          type="text"
          placeholder={e.art === 'klausur' ? 'Thema der Klausur' : e.art === 'hausaufgabe' ? 'Was ist zu tun?' : 'Was steht an?'}
          value={e.titel}
          onChange={(ev) => aendern({ titel: ev.target.value })}
          aria-label="Titel"
        />
        <textarea
          rows={2}
          placeholder="Notiz (freiwillig), z. B. Buch S. 54 Nr. 3a–c"
          value={e.notiz}
          onChange={(ev) => aendern({ notiz: ev.target.value })}
          aria-label="Notiz"
        />

        <div className="knopfgruppe" style={{ marginTop: 0 }} role="group" aria-label="Datum">
          {naechste && (
            <button className={`knopf klein-knopf ${e.datum === naechste ? 'aktiv' : ''}`} onClick={() => aendern({ datum: naechste })}>
              Nächste Stunde
            </button>
          )}
          <button className={`knopf klein-knopf ${e.datum === tagePlus(1) ? 'aktiv' : ''}`} onClick={() => aendern({ datum: tagePlus(1) })}>
            Morgen
          </button>
          <button className={`knopf klein-knopf ${e.datum === tagePlus(7) ? 'aktiv' : ''}`} onClick={() => aendern({ datum: tagePlus(7) })}>
            In einer Woche
          </button>
        </div>
        <input
          type="date"
          value={e.datum}
          min={e.id === undefined ? heuteISO() : undefined}
          onChange={(ev) => aendern({ datum: ev.target.value })}
          aria-label="Fällig am"
          className="datum-feld"
        />

        {fehler && <p className="meldung">Fehler: {fehler}</p>}

        <div className="knopfgruppe">
          <button className="knopf haupt" onClick={speichern}>
            Speichern
          </button>
          <button className="knopf" onClick={() => setEntwurf(null)}>
            Abbrechen
          </button>
          {e.id !== undefined && (
            <button className="knopf gefahr" onClick={loeschen}>
              Löschen
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
