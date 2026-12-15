import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt, type Notiz } from '../db/db'
import { useSpracheingabe, spracheHinweis } from '../lib/sprache'
import { datumSchoen, neueNotiz } from '../lib/notizen'
import { fasseNotizZusammen } from '../lib/zusammenfassung'
import Markdown from '../components/Markdown'
import Zusammenfassung from '../components/Zusammenfassung'
import AutoEintraege from '../components/AutoEintraege'
import { mitschriftNachbearbeiten, termineAusNotizEintragen } from '../lib/extraktion'

// Eine Mitschrift schreiben oder ansehen. Alles wird sofort beim Tippen gespeichert.

// In Markdown zählt ein einfacher Zeilenumbruch nicht. In Mitschriften soll er aber sichtbar sein:
// zwei Leerzeichen am Zeilenende bedeuten in Markdown "hier umbrechen".
function mitUmbruechen(text: string): string {
  return text.replace(/([^\n])\n(?!\n)/g, '$1  \n')
}

export default function Mitschrift() {
  const { id } = useParams()
  const notizId = Number(id)
  const navigate = useNavigate()

  const [notiz, setNotiz] = useState<Notiz | null | undefined>(undefined) // undefined = lädt noch
  const [lesen, setLesen] = useState(false) // Lese-Ansicht mit Formeln
  const [fachWahl, setFachWahl] = useState(false)
  const textfeld = useRef<HTMLTextAreaElement>(null)
  const faecher = useLiveQuery(() => db.faecher.orderBy('name').toArray())
  const [erkennen, setErkennen] = useState<{ laeuft: boolean; meldung: string }>({ laeuft: false, meldung: '' })

  // Beim Verlassen der Mitschrift im Hintergrund: Fach erkennen (falls noch keins) und
  // Hausaufgaben/Termine automatisch eintragen (nur wenn sich der Text geändert hat)
  useEffect(() => () => void mitschriftNachbearbeiten(notizId), [notizId])

  // Einmal aus der Datenbank laden (danach arbeiten wir mit dem Zustand hier)
  useEffect(() => {
    db.notizen.get(notizId).then((n) => {
      setNotiz(n ?? null)
      // Bei einer neuen, leeren Mitschrift gleich Text anzeigen; sonst erst lesen
      if (n && n.text.trim()) setLesen(true)
    })
  }, [notizId])

  // Ein Feld ändern und sofort speichern
  function aendern(felder: Partial<Notiz>) {
    setNotiz((alt) => (alt ? { ...alt, ...felder } : alt))
    db.notizen.update(notizId, felder)
  }

  // Erkannten Text hinten anhängen (mit Leerzeichen oder neuer Zeile davor)
  const sprache = useSpracheingabe((stueck) => {
    setNotiz((alt) => {
      if (!alt) return alt
      const t = alt.text
      const trenner = !t || t.endsWith('\n') || stueck.startsWith('\n') ? '' : ' '
      // Satzanfang groß schreiben
      const neu = t.trimEnd().endsWith('.') || !t.trim() ? stueck.charAt(0).toUpperCase() + stueck.slice(1) : stueck
      const text = t + trenner + neu
      db.notizen.update(notizId, { text })
      return { ...alt, text }
    })
    // ans Ende scrollen, damit man den neuen Text sieht
    requestAnimationFrame(() => {
      const feld = textfeld.current
      if (feld) feld.scrollTop = feld.scrollHeight
    })
  })

  async function loeschen() {
    if (!confirm('Diese Mitschrift wirklich löschen?')) return
    sprache.stoppen()
    await db.notizen.delete(notizId)
    navigate('/notizen')
  }

  if (notiz === undefined) return null
  if (notiz === null) {
    return (
      <div className="seite">
        <h1>Mitschrift</h1>
        <p className="meldung">Fehler: Diese Mitschrift gibt es nicht (mehr).</p>
        <Link to="/notizen">Zurück zu den Notizen</Link>
      </div>
    )
  }

  const fach = faecher?.find((f) => f.id === notiz.fachId)
  const hinweis = spracheHinweis(sprache.art)

  return (
    <div className="seite">
      <div className="kopfzeile">
        <Link to="/notizen" className="knopf zurueck-knopf">
          Zurück
        </Link>
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          <button className={`knopf ${!lesen ? 'aktiv' : ''}`} onClick={() => setLesen(false)}>
            Schreiben
          </button>
          <button
            className={`knopf ${lesen ? 'aktiv' : ''}`}
            onClick={() => {
              sprache.stoppen()
              setLesen(true)
            }}
          >
            Lesen
          </button>
        </div>
      </div>

      <section className="karte mitschrift" style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)' }}>
        {lesen ? (
          <>
            <h1 className="mitschrift-titel">{notiz.titel.trim() || 'Ohne Titel'}</h1>
            <p className="leise klein">
              {fach?.name ?? (notiz.fachId === 0 ? 'Ohne Fach' : 'Fach gelöscht')} · {datumSchoen(notiz.datum)}
            </p>
            <div style={{ marginTop: 12 }}>
              {notiz.text.trim() ? <Markdown text={mitUmbruechen(notiz.text)} /> : <p className="leise">Noch kein Text.</p>}
            </div>
          </>
        ) : (
          <div className="abschnitt">
            <div className="zeile mitschrift-kopf">
              <button className="knopf fach-wahl-knopf" onClick={() => setFachWahl(true)}>
                <span className="farbpunkt" style={{ background: fach?.farbe, marginRight: 8 }} aria-hidden="true" />
                {fach?.name ?? 'Fach wählen'}
              </button>
              <input
                type="date"
                value={notiz.datum}
                onChange={(e) => e.target.value && aendern({ datum: e.target.value })}
                aria-label="Datum"
                className="datum-feld"
              />
            </div>

            <input
              type="text"
              placeholder="Titel (z. B. Thema der Stunde)"
              value={notiz.titel}
              onChange={(e) => aendern({ titel: e.target.value })}
              aria-label="Titel"
            />

            {/* Spracheingabe */}
            {sprache.verfuegbar && (
              <div className="knopfgruppe" style={{ marginTop: 0 }}>
                {sprache.aktiv ? (
                  <button className="knopf gefahr" onClick={sprache.stoppen}>
                    Aufnahme stoppen
                  </button>
                ) : (
                  <button className="knopf" onClick={sprache.starten}>
                    Spracheingabe starten
                  </button>
                )}
              </div>
            )}

            {sprache.aktiv && (
              <div className="aufnahme-anzeige" role="status">
                <strong>Mikrofon an – Spracheingabe läuft.</strong>
                <span className="klein"> Es wird nur der erkannte Text gespeichert, kein Ton.</span>
                <div className="klein leise">{sprache.zwischentext || 'Sprich jetzt … („neue Zeile“, „neuer Absatz“ gehen auch)'}</div>
              </div>
            )}
            {sprache.verarbeitet && <p className="leise klein" role="status">Text wird erkannt …</p>}

            {sprache.fehler && <p className="meldung">Fehler: {sprache.fehler}</p>}
            {hinweis && !sprache.aktiv && <p className="leise klein">{hinweis}</p>}

            <textarea
              ref={textfeld}
              className="mitschrift-text"
              placeholder="Hier mitschreiben … Formeln gehen mit $x^2$, Listen mit „- “ am Zeilenanfang."
              value={notiz.text}
              onChange={(e) => aendern({ text: e.target.value })}
              aria-label="Text der Mitschrift"
            />
            <p className="leise klein">Wird automatisch gespeichert.</p>
          </div>
        )}
      </section>

      <section className="karte">
        <h2>Hausaufgaben und Termine</h2>
        <p className="leise klein">
          Die KI sucht in der Mitschrift nach Hausaufgaben, Klausuren, Abgaben und Terminen und trägt sie unter „Termine“ ein
          (passiert auch automatisch, wenn du die Mitschrift verlässt). Doppelte Einträge werden vermieden.
        </p>
        <div className="knopfgruppe">
          <button
            className="knopf"
            disabled={erkennen.laeuft || notiz.text.trim().length < 20}
            onClick={async () => {
              setErkennen({ laeuft: true, meldung: '' })
              try {
                const e = await termineAusNotizEintragen({ ...notiz, id: notizId })
                const n = e.eingetragen.length
                setErkennen({
                  laeuft: false,
                  meldung:
                    (n === 0 ? 'Nichts Neues gefunden.' : `${n} ${n === 1 ? 'Eintrag' : 'Einträge'} eingetragen.`) +
                    (e.doppelt ? ` ${e.doppelt} schon vorhanden.` : ''),
                })
              } catch (f) {
                setErkennen({ laeuft: false, meldung: 'Fehler: ' + (f as Error).message })
              }
            }}
          >
            {erkennen.laeuft ? 'Sucht …' : 'Jetzt erkennen'}
          </button>
        </div>
        {erkennen.meldung && <p className="meldung">{erkennen.meldung}</p>}
      </section>

      <AutoEintraege notizId={notizId} />

      <section className="karte">
        <h2>Zusammenfassung</h2>
        <p className="leise klein">Die KI fasst diese Mitschrift kurz zusammen und stellt Fragen zur Selbstkontrolle.</p>
        <Zusammenfassung
          knopfText="Zusammenfassen"
          gesperrt={notiz.text.trim().length < 40 ? 'Erst etwas mehr mitschreiben, dann lohnt sich eine Zusammenfassung.' : undefined}
          erstellen={() => fasseNotizZusammen(notiz, fach?.name ?? 'unbekannt')}
          aktionen={[
            {
              text: 'An Mitschrift anhängen',
              tun: (z) => {
                aendern({ text: notiz.text.trimEnd() + '\n\n## Zusammenfassung\n\n' + z.trim() + '\n' })
                setLesen(true)
              },
            },
            {
              text: 'Als neue Mitschrift speichern',
              tun: async (z) => {
                const id = await neueNotiz(notiz.fachId)
                await db.notizen.update(id, { titel: 'Zusammenfassung: ' + (notiz.titel.trim() || datumSchoen(notiz.datum)), text: z.trim() })
                navigate(`/notizen/${id}`)
              },
            },
          ]}
        />
      </section>

      <section className="karte">
        <h2>Lernkarten</h2>
        <p className="leise klein">Die KI schlägt aus dieser Mitschrift Lernkarten zum Abfragen vor.</p>
        <div className="knopfgruppe">
          <Link
            to={`/lernen?notiz=${notizId}`}
            className="knopf"
            style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
            aria-disabled={notiz.text.trim().length < 40}
            onClick={(e) => notiz.text.trim().length < 40 && e.preventDefault()}
          >
            Lernkarten erstellen
          </Link>
        </div>
        {notiz.text.trim().length < 40 && <p className="leise klein">Erst etwas mehr mitschreiben.</p>}
      </section>

      <div className="knopfgruppe">
        <button className="knopf gefahr" onClick={loeschen}>
          Mitschrift löschen
        </button>
      </div>

      {fachWahl && (
        <div className="blatt-hintergrund" onClick={() => setFachWahl(false)}>
          <div className="blatt" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Fach ändern</h2>
            <div className="fach-wahl">
              {(faecher ?? [])
                .filter((f) => wirdGenutzt(f) || f.id === notiz.fachId)
                .map((f) => (
                  <button
                    key={f.id}
                    className={`fach-knopf ${f.id === notiz.fachId ? 'gewaehlt' : ''}`}
                    style={{ borderLeftColor: f.farbe }}
                    onClick={() => {
                      aendern({ fachId: f.id! })
                      setFachWahl(false)
                    }}
                  >
                    {f.name}
                  </button>
                ))}
            </div>
            <button className="knopf" onClick={() => setFachWahl(false)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
