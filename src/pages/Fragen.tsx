import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, wirdGenutzt } from '../db/db'
import { frageKI } from '../lib/ki/router'
import { verkleinereBild } from '../lib/ki/bild'
import { passendesFach, useJetzt } from '../lib/stundenplan'
import { neueNotiz } from '../lib/notizen'
import { useSpracheingabe } from '../lib/sprache'
import {
  bildAusZwischenablage,
  gespraechAlsText,
  ladeGespraech,
  neuesGespraech,
  speichereGespraech,
  systemAnweisung,
  zwischenablageLesbar,
  type Gespraech,
  type GespraechNachricht,
} from '../lib/gespraech'
import Markdown from '../components/Markdown'

// Seite "Fragen": Frage an die KI stellen, gern mit Screenshot.
// Zwei Arten: "Erklären" (normale Antwort) und "Tutor" (Hinweise statt Lösung, Schritt für Schritt).

// Schnelle Antworten unter der letzten KI-Antwort
const SCHNELL_TUTOR = ['Gib mir einen Tipp.', 'Ich verstehe den letzten Schritt nicht.', 'Lösung zeigen']
const SCHNELL_ERKLAEREN = ['Erkläre es einfacher.', 'Zeig mir ein Beispiel.', 'Stell mir eine Kontrollfrage.']

export default function Fragen() {
  const navigate = useNavigate()
  const [g, setG] = useState<Gespraech>(ladeGespraech)
  const [frage, setFrage] = useState('')
  const [laedt, setLaedt] = useState(false)
  const [fehler, setFehler] = useState('')
  const [fachWahl, setFachWahl] = useState<'fach' | 'speichern' | null>(null)
  const dateiFeld = useRef<HTMLInputElement>(null)
  const ende = useRef<HTMLDivElement>(null)
  const anfrageNr = useRef(0) // damit eine alte Antwort nicht in ein neues Gespräch rutscht

  const faecher = useLiveQuery(() => db.faecher.orderBy('name').toArray())
  const genutzt = (faecher ?? []).filter(wirdGenutzt)
  const { info, jetzt } = useJetzt()

  // Fach: selbst gewählt, sonst Vorschlag nach Stundenplan
  const vorschlag = info ? passendesFach(info, jetzt) : undefined
  const fachId = g.fachId === undefined ? vorschlag?.id : g.fachId
  const fach = faecher?.find((f) => f.id === fachId)

  // Gespräch merken, sobald es sich ändert
  useEffect(() => speichereGespraech(g), [g])

  // Nach neuer Nachricht nach unten scrollen
  useEffect(() => {
    ende.current?.scrollIntoView({ block: 'end' })
  }, [g.nachrichten.length, laedt])

  // Spracheingabe für die Frage
  const sprache = useSpracheingabe((stueck) => setFrage((alt) => (alt ? alt.trimEnd() + ' ' : '') + stueck))

  // ---------- Bild ----------

  async function bildSetzen(datei: Blob) {
    setFehler('')
    try {
      const bild = await verkleinereBild(datei)
      setG((alt) => ({ ...alt, bild }))
    } catch (f) {
      setFehler((f as Error).message)
    }
  }

  // Bild einfügen mit "Einsetzen" (Tastatur oder langes Tippen ins Textfeld)
  useEffect(() => {
    function beimEinfuegen(e: ClipboardEvent) {
      const datei = Array.from(e.clipboardData?.files ?? []).find((d) => d.type.startsWith('image/'))
      if (datei) {
        e.preventDefault()
        bildSetzen(datei)
      }
    }
    document.addEventListener('paste', beimEinfuegen)
    return () => document.removeEventListener('paste', beimEinfuegen)
  }, [])

  // Bild hineinziehen (iPad Split View: aus Fotos herüberziehen)
  function beimAblegen(e: React.DragEvent) {
    const datei = Array.from(e.dataTransfer.files).find((d) => d.type.startsWith('image/'))
    if (datei) {
      e.preventDefault()
      bildSetzen(datei)
    }
  }

  // ---------- Fragen ----------

  async function anfragen(nachrichten: GespraechNachricht[]) {
    const nr = ++anfrageNr.current
    setLaedt(true)
    setFehler('')
    try {
      const ergebnis = await frageKI({
        system: systemAnweisung(fach, g.tutor, Boolean(g.bild)),
        nachrichten: nachrichten.map((n) => ({ rolle: n.rolle, text: n.text })),
        bild: g.bild,
      })
      if (nr !== anfrageNr.current) return
      setG((alt) => ({
        ...alt,
        nachrichten: [
          ...nachrichten,
          { rolle: 'assistant', text: ergebnis.text, anbieter: ergebnis.anbieter, ausCache: ergebnis.ausCache },
        ],
      }))
    } catch (f) {
      if (nr !== anfrageNr.current) return
      setFehler((f as Error).message)
    }
    setLaedt(false)
  }

  function senden(text: string) {
    let t = text.trim()
    // Nur ein Bild, kein Text? Dann eine passende Standardfrage
    if (!t && g.bild && g.nachrichten.length === 0) {
      t = g.tutor ? 'Hilf mir bei dieser Aufgabe, aber verrate die Lösung nicht.' : 'Erkläre mir diese Aufgabe.'
    }
    if (!t || laedt) return
    sprache.stoppen()
    const nachrichten: GespraechNachricht[] = [...g.nachrichten, { rolle: 'user', text: t }]
    setG((alt) => ({ ...alt, nachrichten }))
    setFrage('')
    anfragen(nachrichten)
  }

  function neuAnfangen() {
    if (g.nachrichten.length > 0 && !confirm('Neues Gespräch beginnen? Das jetzige wird verworfen.')) return
    anfrageNr.current++
    sprache.stoppen()
    setLaedt(false)
    setFehler('')
    setFrage('')
    setG({ ...neuesGespraech(), tutor: g.tutor })
  }

  // ---------- Als Mitschrift speichern ----------

  async function speichern(zielFachId: number) {
    const ersteFrage = g.nachrichten.find((n) => n.rolle === 'user')?.text.trim() ?? ''
    const id = await neueNotiz(zielFachId)
    await db.notizen.update(id, {
      titel: 'KI: ' + (ersteFrage.length > 50 ? ersteFrage.slice(0, 50) + ' …' : ersteFrage),
      text: gespraechAlsText(g),
    })
    navigate(`/notizen/${id}`)
  }

  const letzte = g.nachrichten[g.nachrichten.length - 1]
  const darfSenden = !laedt && (frage.trim() !== '' || (Boolean(g.bild) && g.nachrichten.length === 0))

  return (
    <div className="seite" onDragOver={(e) => e.preventDefault()} onDrop={beimAblegen}>
      <div className="kopfzeile">
        <h1>Fragen</h1>
        <button className="knopf" onClick={neuAnfangen}>
          Neues Gespräch
        </button>
      </div>

      {/* Einstellungen für das Gespräch: Fach und Art */}
      <section className="karte abschnitt" style={{ marginTop: 0 }}>
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          <button className="knopf fach-wahl-knopf" onClick={() => setFachWahl('fach')}>
            {fach && <span className="farbpunkt" style={{ background: fach.farbe, marginRight: 8 }} aria-hidden="true" />}
            {fach ? fach.name : 'Ohne Fach'}
          </button>
          <div className="umschalter" role="group" aria-label="Art der Hilfe">
            <button className={`knopf ${!g.tutor ? 'aktiv' : ''}`} onClick={() => setG({ ...g, tutor: false })}>
              Erklären
            </button>
            <button className={`knopf ${g.tutor ? 'aktiv' : ''}`} onClick={() => setG({ ...g, tutor: true })}>
              Tutor
            </button>
          </div>
        </div>
        <p className="leise klein">
          {g.tutor
            ? 'Tutor: Die KI verrät die Lösung nicht, sondern hilft dir mit Hinweisen und Fragen Schritt für Schritt. Mit „Lösung zeigen“ bekommst du sie doch.'
            : 'Erklären: Die KI erklärt dir die Aufgabe Schritt für Schritt mit Ergebnis.'}
          {g.fachId === undefined && fach ? ' Fach nach Stundenplan vorgeschlagen.' : ''}
        </p>
      </section>

      {/* Bild zur Frage */}
      <section className="karte">
        <h2>Bild zur Frage</h2>
        {g.bild ? (
          <img className="frage-bild" src={`data:${g.bild.mime};base64,${g.bild.base64}`} alt="Bild zur Frage" />
        ) : (
          <p className="leise klein">
            Kein Bild. Wähle einen Screenshot oder ein Foto, füge eins aus der Zwischenablage ein oder ziehe es hierher.
          </p>
        )}
        <div className="knopfgruppe">
          <button className="knopf" onClick={() => dateiFeld.current?.click()}>
            {g.bild ? 'Anderes Bild' : 'Screenshot oder Foto wählen'}
          </button>
          {zwischenablageLesbar && (
            <button
              className="knopf"
              onClick={async () => {
                try {
                  await bildSetzen(await bildAusZwischenablage())
                } catch (f) {
                  setFehler((f as Error).message)
                }
              }}
            >
              Aus Zwischenablage
            </button>
          )}
          {g.bild && (
            <button className="knopf" onClick={() => setG({ ...g, bild: undefined })}>
              Bild entfernen
            </button>
          )}
        </div>
        <input
          ref={dateiFeld}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const datei = e.target.files?.[0]
            e.target.value = ''
            if (datei) bildSetzen(datei)
          }}
        />
        {g.bild && g.nachrichten.length > 0 && (
          <p className="leise klein">Das Bild wird bei jeder Nachfrage mitgeschickt, damit die KI es weiter sieht.</p>
        )}
      </section>

      {/* Das Gespräch */}
      {g.nachrichten.length > 0 && (
        <section className="gespraech">
          {g.nachrichten.map((n, i) =>
            n.rolle === 'user' ? (
              <div key={i} className="nachricht du">
                <div className="leise klein">Du</div>
                <div className="umbruch">{n.text}</div>
              </div>
            ) : (
              <div key={i} className="nachricht ki">
                <div className="leise klein">
                  {n.anbieter ?? 'KI'}
                  {n.ausCache ? ' (aus dem Speicher)' : ''}
                </div>
                <Markdown text={n.text} />
              </div>
            ),
          )}
        </section>
      )}

      {laedt && <p className="leise" role="status">Die KI denkt nach …</p>}
      {fehler && (
        <div className="abschnitt">
          <p className="meldung umbruch">Fehler: {fehler}</p>
          {letzte?.rolle === 'user' && !laedt && (
            <div className="knopfgruppe" style={{ marginTop: 0 }}>
              <button className="knopf" onClick={() => anfragen(g.nachrichten)}>
                Nochmal versuchen
              </button>
            </div>
          )}
        </div>
      )}

      {/* Schnelle Antworten */}
      {letzte?.rolle === 'assistant' && !laedt && (
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          {(g.tutor ? SCHNELL_TUTOR : SCHNELL_ERKLAEREN).map((s) => (
            <button key={s} className="knopf" onClick={() => senden(s)}>
              {s.replace(/\.$/, '')}
            </button>
          ))}
        </div>
      )}

      {/* Eingabe */}
      <section className="karte abschnitt" style={{ marginTop: 0 }}>
        {sprache.aktiv && (
          <div className="aufnahme-anzeige" role="status">
            <strong>Mikrofon an – Spracheingabe läuft.</strong>
            <span className="klein"> Es wird nur der erkannte Text verwendet, kein Ton gespeichert.</span>
            <div className="klein leise">{sprache.zwischentext || 'Sprich jetzt …'}</div>
          </div>
        )}
        {sprache.verarbeitet && <p className="leise klein" role="status">Text wird erkannt …</p>}
        {sprache.fehler && <p className="meldung">Fehler: {sprache.fehler}</p>}
        <textarea
          rows={3}
          value={frage}
          onChange={(e) => setFrage(e.target.value)}
          placeholder={
            g.nachrichten.length === 0
              ? g.bild
                ? 'Was möchtest du zum Bild wissen? (Leer lassen = „Erkläre mir diese Aufgabe“)'
                : 'Deine Frage …'
              : g.tutor
                ? 'Deine Antwort oder Nachfrage …'
                : 'Nachfrage …'
          }
          aria-label="Frage"
        />
        <div className="knopfgruppe" style={{ marginTop: 0 }}>
          <button className="knopf haupt" onClick={() => senden(frage)} disabled={!darfSenden}>
            {laedt ? 'Denke nach …' : 'Senden'}
          </button>
          {sprache.verfuegbar &&
            (sprache.aktiv ? (
              <button className="knopf gefahr" onClick={sprache.stoppen}>
                Aufnahme stoppen
              </button>
            ) : (
              <button className="knopf" onClick={sprache.starten}>
                Sprechen
              </button>
            ))}
          {letzte?.rolle === 'assistant' && (
            <button
              className="knopf"
              onClick={() => (fach?.id !== undefined ? speichern(fach.id) : setFachWahl('speichern'))}
            >
              Als Mitschrift speichern
            </button>
          )}
        </div>
      </section>
      <div ref={ende} />

      {/* Fach wählen */}
      {fachWahl && (
        <div className="blatt-hintergrund" onClick={() => setFachWahl(null)}>
          <div className="blatt" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>{fachWahl === 'speichern' ? 'In welchem Fach speichern?' : 'Welches Fach?'}</h2>
            {genutzt.length === 0 && <p className="leise">Noch keine Fächer angelegt (Seite „Fächer“).</p>}
            <div className="fach-wahl">
              {genutzt.map((f) => (
                <button
                  key={f.id}
                  className={`fach-knopf ${f.id === fachId ? 'gewaehlt' : ''}`}
                  style={{ borderLeftColor: f.farbe }}
                  onClick={() => {
                    setFachWahl(null)
                    if (fachWahl === 'speichern') speichern(f.id!)
                    else setG({ ...g, fachId: f.id })
                  }}
                >
                  {f.name}
                </button>
              ))}
              {fachWahl === 'fach' && (
                <button
                  className={`fach-knopf ${fachId === undefined || fachId === null ? 'gewaehlt' : ''}`}
                  onClick={() => {
                    setFachWahl(null)
                    setG({ ...g, fachId: null })
                  }}
                >
                  Ohne Fach
                </button>
              )}
            </div>
            <button className="knopf" onClick={() => setFachWahl(null)}>
              Abbrechen
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
