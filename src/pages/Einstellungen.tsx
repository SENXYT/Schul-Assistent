import { useRef, useState } from 'react'
import { exportieren, importieren } from '../db/backup'
import { ladeThema, setzeThema, type Thema } from '../lib/theme'
import KiEinstellungen from '../components/KiEinstellungen'
import KiTest from '../components/KiTest'
import Berechtigungen from '../components/Berechtigungen'
import { db } from '../db/db'
import { EINSTELLUNG_SPRACHE, useSpracheArt, type SpracheArt } from '../lib/sprache'

export default function Einstellungen() {
  const [thema, setThemaState] = useState<Thema>(ladeThema())
  const [meldung, setMeldung] = useState<string>('')
  const dateiFeld = useRef<HTMLInputElement>(null)

  function themaWaehlen(t: Thema) {
    setzeThema(t)
    setThemaState(t)
  }

  async function sicherungLaden(e: React.ChangeEvent<HTMLInputElement>) {
    const datei = e.target.files?.[0]
    e.target.value = '' // damit dieselbe Datei nochmal gewählt werden kann
    if (!datei) return
    if (!confirm('Achtung: Deine jetzigen Daten werden durch die Sicherung ersetzt. Fortfahren?')) return
    try {
      setMeldung((await importieren(datei)))
    } catch (fehler) {
      setMeldung('Fehler: ' + (fehler as Error).message)
    }
  }

  return (
    <div className="seite">
      <h1>Einstellungen</h1>

      <section className="karte">
        <h2>Aussehen</h2>
        <div className="knopfgruppe" role="radiogroup" aria-label="Farbschema">
          {(['system', 'hell', 'dunkel'] as Thema[]).map((t) => (
            <button
              key={t}
              role="radio"
              aria-checked={thema === t}
              className={thema === t ? 'knopf aktiv' : 'knopf'}
              onClick={() => themaWaehlen(t)}
            >
              {t === 'system' ? 'Wie Gerät' : t === 'hell' ? 'Hell' : 'Dunkel'}
            </button>
          ))}
        </div>
      </section>

      <section className="karte">
        <h2>Sicherung</h2>
        <p className="leise">
          Deine Daten liegen nur auf diesem Gerät. Lade ab und zu eine Sicherung herunter. API-Schlüssel sind darin nie
          enthalten.
        </p>
        <div className="knopfgruppe">
          <button className="knopf haupt" onClick={() => exportieren()}>
            Sicherung herunterladen
          </button>
          <button className="knopf" onClick={() => dateiFeld.current?.click()}>
            Sicherung einspielen
          </button>
          <input ref={dateiFeld} type="file" accept="application/json,.json" hidden onChange={sicherungLaden} />
        </div>
        {meldung && <p className="meldung">{meldung}</p>}
      </section>

      <section className="karte">
        <h2>KI-Anbieter</h2>
        <KiEinstellungen />
      </section>

      <SpracheEinstellung />

      <section className="karte">
        <h2>Berechtigungen</h2>
        <Berechtigungen />
      </section>

      <section className="karte">
        <h2>KI ausprobieren</h2>
        <KiTest />
      </section>
    </div>
  )
}

// Welche Spracherkennung soll die Spracheingabe nutzen?
function SpracheEinstellung() {
  const { art, gewaehlt, geladen } = useSpracheArt()
  if (!geladen) return null
  const wahl: { id: SpracheArt; name: string }[] = [
    { id: 'automatisch', name: 'Automatisch' },
    { id: 'groq', name: 'Groq Whisper' },
    { id: 'browser', name: 'Browser' },
  ]
  return (
    <section className="karte">
      <h2>Spracheingabe</h2>
      <div className="knopfgruppe" role="radiogroup" aria-label="Spracherkennung">
        {wahl.map((w) => (
          <button
            key={w.id}
            role="radio"
            aria-checked={gewaehlt === w.id}
            className={gewaehlt === w.id ? 'knopf aktiv' : 'knopf'}
            onClick={() => db.einstellungen.put({ schluessel: EINSTELLUNG_SPRACHE, wert: w.id })}
          >
            {w.name}
          </button>
        ))}
      </div>
      <p className="leise klein">
        Groq Whisper erkennt sehr genau und braucht den Groq-Schlüssel (oben). Der Ton geht nur zum Erkennen an Groq und wird
        nirgends gespeichert. „Browser“ nutzt die eingebaute Erkennung von Chrome bzw. Safari. „Automatisch“ nimmt Groq, wenn
        ein Schlüssel da ist.
      </p>
      <p className={art ? '' : 'meldung'}>
        {art === 'groq'
          ? 'Benutzt gerade: Groq Whisper.'
          : art === 'browser'
            ? 'Benutzt gerade: Spracherkennung des Browsers.'
            : 'Fehler: Die gewählte Spracheingabe geht auf diesem Gerät nicht (Groq-Schlüssel fehlt oder Browser kann es nicht).'}
      </p>
    </section>
  )
}
