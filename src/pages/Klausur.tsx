import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type LernSchritt } from '../db/db'
import { datumSchoen, notizTitel } from '../lib/notizen'
import { tageBis, wannText } from '../lib/termine'
import { einfacherLernplan, fortschritt, kiLernplan, lernTage, themenListe } from '../lib/klausuren'

// Eine Klausur im Detail: Themen, Lernplan bis zum Klausurtag, Links zu Lernkarten und Mitschriften.

export default function Klausur() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const [ki, setKi] = useState<'' | 'laedt'>('')
  const [meldung, setMeldung] = useState('')
  const [aendern, setAendern] = useState(false)
  const [neuerSchritt, setNeuerSchritt] = useState('')
  // Was gerade getippt wird (sofort anzeigen, im Hintergrund speichern – sonst springt der Cursor)
  const [themenText, setThemenText] = useState<string | null>(null)
  const [titelText, setTitelText] = useState<string | null>(null)

  const daten = useLiveQuery(async () => {
    const klausur = (await db.termine.get(id)) ?? null
    return {
      klausur,
      faecher: await db.faecher.toArray(),
      notizen: klausur?.fachId !== undefined ? await db.notizen.where('fachId').equals(klausur.fachId).toArray() : [],
      karten: klausur?.fachId !== undefined ? await db.karten.where('fachId').equals(klausur.fachId).count() : 0,
    }
  }, [id])
  if (!daten) return null

  const k = daten.klausur
  if (!k || k.art !== 'klausur') {
    return (
      <div className="seite">
        <h1>Klausur</h1>
        <p className="meldung">Fehler: Diese Klausur gibt es nicht (mehr).</p>
        <Link to="/klausuren">Zurück zu den Klausuren</Link>
      </div>
    )
  }

  const fach = daten.faecher.find((f) => f.id === k.fachId)
  const fachName = fach?.name ?? 'Ohne Fach'
  const plan = k.lernplan ?? []
  const { fertig, gesamt } = fortschritt(plan)
  const tage = tageBis(k.datum)
  const themen = themenListe(themenText ?? k.themen)

  const speichern = (felder: Partial<typeof k>) => db.termine.update(id, felder)
  const planSpeichern = (neu: LernSchritt[]) => speichern({ lernplan: [...neu].sort((a, b) => a.datum.localeCompare(b.datum)) })

  function ersetzenErlaubt(): boolean {
    return plan.length === 0 || confirm('Den bisherigen Lernplan ersetzen? Abgehakte Schritte gehen dabei verloren.')
  }

  function einfachErstellen() {
    if (!ersetzenErlaubt()) return
    const neu = einfacherLernplan(themen, k!.datum)
    if (neu.length === 0) return setMeldung('Fehler: Die Klausur ist heute oder schon vorbei – kein Lernplan mehr möglich.')
    planSpeichern(neu)
    setMeldung(themen.length ? '' : 'Tipp: Trage oben Themen ein, dann wird der Lernplan genauer.')
  }

  async function kiErstellen() {
    if (!ersetzenErlaubt()) return
    setKi('laedt')
    setMeldung('')
    try {
      planSpeichern(await kiLernplan(k!, fachName, daten!.notizen))
    } catch (f) {
      setMeldung('Fehler: ' + (f as Error).message)
    } finally {
      setKi('')
    }
  }

  // Titel der Mitschriften der letzten 8 Wochen als Themen vorschlagen
  function themenVorschlagen() {
    const grenze = new Date()
    grenze.setDate(grenze.getDate() - 56)
    const ab = grenze.toLocaleDateString('sv')
    const vorhanden = new Set(themen.map((t) => t.toLowerCase()))
    const neu = daten!.notizen
      .filter((n) => n.datum >= ab && n.titel.trim())
      .sort((a, b) => a.datum.localeCompare(b.datum))
      .map((n) => notizTitel(n))
      .filter((t) => !vorhanden.has(t.toLowerCase()) && (vorhanden.add(t.toLowerCase()), true))
    if (neu.length === 0) return setMeldung('Keine neuen Themen gefunden (Mitschriften der letzten 8 Wochen mit Titel).')
    const text = [...themen, ...neu].join('\n')
    setThemenText(text)
    speichern({ themen: text })
    setMeldung(`${neu.length} Themen aus Mitschriften übernommen. Nicht passende einfach löschen.`)
  }

  function schrittHinzufuegen() {
    if (!neuerSchritt.trim()) return
    const tageListe = lernTage(k!.datum)
    const datum = tageListe[0] ?? k!.datum
    planSpeichern([...plan, { datum, text: neuerSchritt.trim(), erledigt: false }])
    setNeuerSchritt('')
  }

  async function loeschen() {
    if (!confirm('Diese Klausur samt Lernplan löschen?')) return
    await db.termine.delete(id)
    navigate('/klausuren')
  }

  // Lernplan nach Tagen gruppieren
  const tagGruppen = new Map<string, { schritt: LernSchritt; index: number }[]>()
  plan.forEach((schritt, index) => {
    const liste = tagGruppen.get(schritt.datum) ?? []
    liste.push({ schritt, index })
    tagGruppen.set(schritt.datum, liste)
  })

  return (
    <div className="seite">
      <div className="kopfzeile">
        <Link to="/klausuren" className="knopf zurueck-knopf">
          Zurück
        </Link>
        <button className={`knopf ${aendern ? 'aktiv' : ''}`} onClick={() => setAendern(!aendern)}>
          {aendern ? 'Fertig' : 'Ändern'}
        </button>
      </div>

      <section className="karte mitschrift" style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)' }}>
        <h1 className="mitschrift-titel">Klausur {fachName}</h1>
        {aendern ? (
          <div className="abschnitt">
            <input
              type="text"
              value={titelText ?? k.titel}
              onChange={(e) => {
                setTitelText(e.target.value)
                speichern({ titel: e.target.value })
              }}
              placeholder="Thema der Klausur"
              aria-label="Thema"
            />
            <input
              type="date"
              value={k.datum}
              onChange={(e) => e.target.value && speichern({ datum: e.target.value })}
              aria-label="Datum"
              className="datum-feld"
            />
            <div className="knopfgruppe">
              <button className="knopf gefahr" onClick={loeschen}>
                Klausur löschen
              </button>
            </div>
          </div>
        ) : (
          <>
            {(titelText ?? k.titel) && <p>{titelText ?? k.titel}</p>}
            <p className="leise">
              {datumSchoen(k.datum)}
              {tage >= 0 && <span className={tage <= 3 ? 'warnung' : ''}> · {wannText(k.datum)}</span>}
              {tage < 0 && ' · vorbei'}
            </p>
          </>
        )}
      </section>

      <section className="karte">
        <h2>Themen</h2>
        <textarea
          rows={Math.max(3, themen.length + 1)}
          value={themenText ?? k.themen ?? ''}
          onChange={(e) => {
            setThemenText(e.target.value)
            speichern({ themen: e.target.value })
          }}
          placeholder={'Eins pro Zeile, z. B.\nKettenregel\nKurvendiskussion'}
          aria-label="Themen der Klausur"
        />
        <div className="knopfgruppe">
          <button className="knopf" onClick={themenVorschlagen} disabled={daten.notizen.length === 0}>
            Aus Mitschriften vorschlagen
          </button>
        </div>
      </section>

      <section className="karte">
        <h2>Lernplan</h2>
        {gesamt > 0 && (
          <p>
            {fertig} von {gesamt} Schritten erledigt.
          </p>
        )}
        {gesamt === 0 && tage > 0 && (
          <p className="leise">
            Noch kein Lernplan. Die App verteilt deine Themen auf die {tage === 1 ? 'verbleibende Tag' : `${tage} verbleibenden Tage`}:
            erst erarbeiten, dann üben, am Tag vor der Klausur alles wiederholen.
          </p>
        )}
        {tage > 0 && (
          <div className="knopfgruppe">
            <button className="knopf haupt" onClick={einfachErstellen} disabled={ki === 'laedt'}>
              {gesamt ? 'Neu erstellen' : 'Lernplan erstellen'}
            </button>
            <button className="knopf" onClick={kiErstellen} disabled={ki === 'laedt'}>
              {ki === 'laedt' ? 'KI plant …' : 'Mit KI erstellen'}
            </button>
          </div>
        )}
        {meldung && <p className={meldung.startsWith('Fehler') ? 'meldung umbruch' : 'umbruch'}>{meldung}</p>}

        {[...tagGruppen.entries()].map(([datum, schritte]) => {
          const n = tageBis(datum)
          const liegengeblieben = n < 0 && schritte.some(({ schritt }) => !schritt.erledigt)
          return (
            <div key={datum}>
              <h3 className={`termin-gruppe ${liegengeblieben ? 'warnung' : ''}`}>
                {n === 0 ? 'Heute' : n === 1 ? 'Morgen' : datumSchoen(datum)}
                {liegengeblieben ? ' – nachholen' : ''}
              </h3>
              <ul className="termin-liste">
                {schritte.map(({ schritt, index }) => (
                  <li key={index} className={`termin-zeile ${schritt.erledigt ? 'gedimmt' : ''}`}>
                    <label className="termin-haken">
                      <input
                        type="checkbox"
                        className="haken"
                        checked={schritt.erledigt}
                        onChange={(e) => planSpeichern(plan.map((s, i) => (i === index ? { ...s, erledigt: e.target.checked } : s)))}
                        aria-label={schritt.erledigt ? 'Als offen markieren' : 'Als erledigt markieren'}
                      />
                    </label>
                    <div className={`termin-text ${schritt.erledigt ? 'durchgestrichen' : ''}`}>{schritt.text}</div>
                    {aendern && (
                      <button className="knopf klein-knopf" onClick={() => planSpeichern(plan.filter((_, i) => i !== index))}>
                        Entfernen
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )
        })}

        {tage > 0 && (
          <div className="zeile" style={{ marginTop: 12 }}>
            <input
              type="text"
              value={neuerSchritt}
              onChange={(e) => setNeuerSchritt(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && schrittHinzufuegen()}
              placeholder="Eigenen Schritt für heute hinzufügen"
              aria-label="Eigener Schritt"
            />
            <button className="knopf" onClick={schrittHinzufuegen} disabled={!neuerSchritt.trim()}>
              Hinzufügen
            </button>
          </div>
        )}
        {gesamt > 0 && <p className="leise klein">Schritte entfernen: oben auf „Ändern“ tippen.</p>}
      </section>

      <section className="karte">
        <h2>Lernhilfen</h2>
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          <Link to={`/lernen?fach=${k.fachId ?? ''}`} className="knopf link-knopf">
            Lernkarten {fachName} ({daten.karten})
          </Link>
          <Link to={`/notizen?fach=${k.fachId ?? ''}`} className="knopf link-knopf">
            Mitschriften und Lernzettel ({daten.notizen.length})
          </Link>
          <Link to="/fragen" className="knopf link-knopf">
            KI fragen
          </Link>
        </div>
        <p className="leise klein">
          Unter „Mitschriften und Lernzettel“ kann die KI aus allen Mitschriften des Fachs einen Lernzettel machen. Aus einer
          Mitschrift lassen sich auch Lernkarten erstellen.
        </p>
      </section>
    </div>
  )
}
