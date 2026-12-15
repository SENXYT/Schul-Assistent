import { useEffect, useState } from 'react'
import { ANBIETER, type AnbieterId } from '../lib/ki/anbieter'
import {
  cacheLeeren,
  frageKI,
  ladeAnbieterEinstellungen,
  ladeSchluessel,
  ladeZaehler,
  speichereAnbieterEinstellungen,
  speichereSchluessel,
  type AnbieterEinstellung,
} from '../lib/ki/router'

// Einstellungen für die KI-Anbieter: Schlüssel, Reihenfolge, Modelle, Test.

export default function KiEinstellungen() {
  const [liste, setListe] = useState<AnbieterEinstellung[]>([])
  const [schluessel, setSchluessel] = useState<Partial<Record<AnbieterId, string>>>({})
  const [zaehler, setZaehler] = useState<Partial<Record<AnbieterId, number>>>({})
  const [offen, setOffen] = useState<AnbieterId | null>(null) // welcher Anbieter ist aufgeklappt
  const [sichtbar, setSichtbar] = useState(false) // Schlüssel im Klartext zeigen?
  const [testMeldung, setTestMeldung] = useState<Partial<Record<AnbieterId, string>>>({})
  const [meldung, setMeldung] = useState('')

  // Beim Öffnen alles aus der Datenbank laden
  useEffect(() => {
    ;(async () => {
      const l = await ladeAnbieterEinstellungen()
      const s: Partial<Record<AnbieterId, string>> = {}
      for (const a of l) s[a.id] = await ladeSchluessel(a.id)
      setListe(l)
      setSchluessel(s)
      setZaehler(await ladeZaehler())
    })()
  }, [])

  function aendern(neu: AnbieterEinstellung[]) {
    setListe(neu)
    speichereAnbieterEinstellungen(neu)
  }

  function feldAendern(id: AnbieterId, feld: Partial<AnbieterEinstellung>) {
    aendern(liste.map((e) => (e.id === id ? { ...e, ...feld } : e)))
  }

  // Reihenfolge ändern: Anbieter weiter nach oben/unten schieben
  function verschieben(index: number, richtung: -1 | 1) {
    const ziel = index + richtung
    if (ziel < 0 || ziel >= liste.length) return
    const neu = [...liste]
    ;[neu[index], neu[ziel]] = [neu[ziel], neu[index]]
    aendern(neu)
  }

  function schluesselAendern(id: AnbieterId, wert: string) {
    setSchluessel({ ...schluessel, [id]: wert })
    speichereSchluessel(id, wert)
  }

  async function testen(id: AnbieterId) {
    setTestMeldung({ ...testMeldung, [id]: '⏳ Teste …' })
    try {
      const e = await frageKI(
        { nachrichten: [{ rolle: 'user', text: 'Antworte nur mit dem Wort: OK' }] },
        { nurAnbieter: id, ohneCache: true },
      )
      setTestMeldung((t) => ({ ...t, [id]: `Funktioniert. Antwort: „${e.text.trim().slice(0, 40)}“` }))
    } catch (fehler) {
      setTestMeldung((t) => ({ ...t, [id]: 'Fehler: ' + (fehler as Error).message.replace('Kein Anbieter konnte antworten:\n• ', '') }))
    }
    setZaehler(await ladeZaehler())
  }

  if (liste.length === 0) return <p className="leise">Lade …</p>

  return (
    <div className="ki-liste">
      <p className="leise">
        Trage für mindestens einen Anbieter einen kostenlosen API-Schlüssel ein. Die Anbieter werden von oben nach unten
        probiert: Ist einer am Limit oder gestört, antwortet automatisch der nächste. Schlüssel bleiben nur auf diesem
        Gerät und kommen nie in die Sicherung.
      </p>

      {liste.map((e, i) => {
        const info = ANBIETER.find((a) => a.id === e.id)!
        const hatSchluessel = Boolean(schluessel[e.id])
        const istOffen = offen === e.id
        return (
          <div key={e.id} className={'ki-anbieter' + (e.aktiv ? '' : ' aus')}>
            <div className="ki-kopf">
              <span className="ki-nummer">{i + 1}</span>
              <button className="ki-name" onClick={() => setOffen(istOffen ? null : e.id)} aria-expanded={istOffen}>
                <strong>{info.name}</strong>
                <span className="leise klein">
                  {hatSchluessel ? 'Schlüssel eingetragen' : 'kein Schlüssel'} · heute {zaehler[e.id] ?? 0}
                  {e.tageslimit > 0 ? ` / ${e.tageslimit}` : ''} Anfragen
                  {e.bildModell.trim() ? ' · Bilder' : ''}
                </span>
              </button>
              <button className="knopf klein-knopf" onClick={() => verschieben(i, -1)} disabled={i === 0} aria-label="nach oben">
                ▲
              </button>
              <button
                className="knopf klein-knopf"
                onClick={() => verschieben(i, 1)}
                disabled={i === liste.length - 1}
                aria-label="nach unten"
              >
                ▼
              </button>
            </div>

            {istOffen && (
              <div className="ki-details">
                <label className="schalter">
                  <input type="checkbox" checked={e.aktiv} onChange={(ev) => feldAendern(e.id, { aktiv: ev.target.checked })} />
                  Anbieter benutzen
                </label>

                <label className="feld">
                  API-Schlüssel
                  <div className="zeile">
                    <input
                      type={sichtbar ? 'text' : 'password'}
                      value={schluessel[e.id] ?? ''}
                      onChange={(ev) => schluesselAendern(e.id, ev.target.value)}
                      autoComplete="off"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="hier einfügen"
                    />
                    <button className="knopf" onClick={() => setSichtbar(!sichtbar)} aria-label="Schlüssel zeigen">
                      {sichtbar ? 'Verbergen' : 'Zeigen'}
                    </button>
                  </div>
                  <a href={info.schluesselLink} target="_blank" rel="noreferrer" className="klein">
                    Kostenlosen Schlüssel holen ↗
                  </a>
                </label>

                <label className="feld">
                  Modell für Text
                  <input
                    value={e.modell}
                    onChange={(ev) => feldAendern(e.id, { modell: ev.target.value })}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </label>

                <label className="feld">
                  Modell für Bilder <span className="leise klein">(leer lassen = keine Bilder an diesen Anbieter)</span>
                  <input
                    value={e.bildModell}
                    onChange={(ev) => feldAendern(e.id, { bildModell: ev.target.value })}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </label>

                <label className="feld">
                  Eigenes Tageslimit <span className="leise klein">(0 = keins)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={e.tageslimit}
                    onChange={(ev) => feldAendern(e.id, { tageslimit: Math.max(0, Number(ev.target.value) || 0) })}
                  />
                </label>

                <div className="knopfgruppe">
                  <button className="knopf haupt" onClick={() => testen(e.id)} disabled={!hatSchluessel}>
                    Verbindung testen
                  </button>
                  <button
                    className="knopf"
                    onClick={() => feldAendern(e.id, { modell: info.standardModell, bildModell: info.standardBildModell })}
                  >
                    Standard-Modelle
                  </button>
                </div>
                {testMeldung[e.id] && <p className="umbruch">{testMeldung[e.id]}</p>}
              </div>
            )}
          </div>
        )
      })}

      <div className="knopfgruppe">
        <button
          className="knopf"
          onClick={async () => {
            await cacheLeeren()
            setMeldung('Gespeicherte KI-Antworten gelöscht.')
          }}
        >
          Antwort-Speicher leeren
        </button>
      </div>
      {meldung && <p className="meldung">{meldung}</p>}
    </div>
  )
}
