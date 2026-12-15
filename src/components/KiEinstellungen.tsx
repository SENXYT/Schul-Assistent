import { useEffect, useState } from 'react'
import { ANBIETER, type AnbieterId } from '../lib/ki/anbieter'
import {
  cacheLeeren,
  frageKI,
  ladeAnbieterEinstellungen,
  ladeSchluessel,
  ladeZaehler,
  richteSchluesselEin,
  speichereAnbieterEinstellungen,
  speichereSchluessel,
  waehleModelleNeu,
  type AnbieterEinstellung,
} from '../lib/ki/router'

// Einstellungen für die KI: Schlüssel einfügen – die App erkennt den Anbieter,
// prüft den Schlüssel und sucht die Modelle selbst aus. Alles andere ist "für Fortgeschrittene".

export default function KiEinstellungen() {
  const [liste, setListe] = useState<AnbieterEinstellung[]>([])
  const [hatSchluessel, setHatSchluessel] = useState<Partial<Record<AnbieterId, boolean>>>({})
  const [zaehler, setZaehler] = useState<Partial<Record<AnbieterId, number>>>({})
  const [eingabe, setEingabe] = useState('')
  const [richtetEin, setRichtetEin] = useState(false)
  const [einrichtungMeldung, setEinrichtungMeldung] = useState('')
  const [offen, setOffen] = useState<AnbieterId | null>(null) // welcher Anbieter ist aufgeklappt
  const [testMeldung, setTestMeldung] = useState<Partial<Record<AnbieterId, string>>>({})
  const [meldung, setMeldung] = useState('')

  // Alles aus der Datenbank (neu) laden
  async function neuLaden() {
    const l = await ladeAnbieterEinstellungen()
    const s: Partial<Record<AnbieterId, boolean>> = {}
    for (const a of l) s[a.id] = Boolean(await ladeSchluessel(a.id))
    setListe(l)
    setHatSchluessel(s)
    setZaehler(await ladeZaehler())
  }

  useEffect(() => {
    neuLaden()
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

  // Schlüssel einfügen → alles automatisch einrichten
  async function einrichten(text = eingabe) {
    if (!text.trim() || richtetEin) return
    setRichtetEin(true)
    setEinrichtungMeldung('Prüfe den Schlüssel …')
    try {
      const e = await richteSchluesselEin(text)
      setEingabe('')
      setEinrichtungMeldung(
        `Fertig: ${e.name} ist eingerichtet und funktioniert.` +
          (e.bildModell ? ' Kann auch Bilder (Screenshots) verstehen.' : ' Bekommt keine Bilder (kann keine verstehen).'),
      )
      await neuLaden()
    } catch (f) {
      setEinrichtungMeldung('Fehler: ' + (f as Error).message)
    } finally {
      setRichtetEin(false)
    }
  }

  async function entfernen(id: AnbieterId) {
    const name = ANBIETER.find((a) => a.id === id)!.name
    if (!confirm(`Schlüssel für ${name} von diesem Gerät löschen?`)) return
    await speichereSchluessel(id, '')
    await neuLaden()
  }

  async function testen(id: AnbieterId) {
    setTestMeldung({ ...testMeldung, [id]: 'Teste …' })
    try {
      const e = await frageKI(
        { nachrichten: [{ rolle: 'user', text: 'Antworte nur mit dem Wort: OK' }] },
        { nurAnbieter: id, ohneCache: true },
      )
      setTestMeldung((t) => ({ ...t, [id]: `Funktioniert. Antwort: „${e.text.trim().slice(0, 40)}“` }))
    } catch (fehler) {
      setTestMeldung((t) => ({ ...t, [id]: 'Fehler: ' + (fehler as Error).message.replace('Kein Anbieter konnte antworten:\n• ', '') }))
    }
    await neuLaden() // Modelle könnten automatisch neu gewählt worden sein
  }

  async function modelleNeu(id: AnbieterId) {
    setTestMeldung({ ...testMeldung, [id]: 'Suche passende Modelle …' })
    try {
      const w = await waehleModelleNeu(id)
      setTestMeldung((t) => ({ ...t, [id]: `Gewählt: ${w.modell}${w.bildModell ? ` (Bilder: ${w.bildModell})` : ' (keine Bilder)'}` }))
    } catch (f) {
      setTestMeldung((t) => ({ ...t, [id]: 'Fehler: ' + (f as Error).message }))
    }
    await neuLaden()
  }

  if (liste.length === 0) return <p className="leise">Lade …</p>

  const eingerichtet = liste.filter((e) => hatSchluessel[e.id])
  const fehlend = ANBIETER.filter((a) => !hatSchluessel[a.id])

  return (
    <div className="ki-liste">
      <div className="feld">
        <label htmlFor="ki-schluessel">API-Schlüssel einfügen</label>
        <div className="zeile">
          <input
            id="ki-schluessel"
            type="password"
            value={eingabe}
            onChange={(ev) => setEingabe(ev.target.value)}
            onPaste={(ev) => {
              // Beim Einfügen sofort einrichten – kein weiterer Knopf nötig
              const text = ev.clipboardData.getData('text')
              if (text.trim()) {
                ev.preventDefault()
                setEingabe(text.trim())
                einrichten(text)
              }
            }}
            onKeyDown={(ev) => ev.key === 'Enter' && einrichten()}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="hier einfügen"
            disabled={richtetEin}
          />
          <button className="knopf haupt" onClick={() => einrichten()} disabled={richtetEin || !eingabe.trim()}>
            Einrichten
          </button>
        </div>
        <p className="leise klein">
          Die App erkennt selbst, von welchem Anbieter der Schlüssel ist, prüft ihn und wählt die passenden Modelle. Schlüssel
          bleiben nur auf diesem Gerät und kommen nie in die Sicherung.
        </p>
        {einrichtungMeldung && (
          <p className={einrichtungMeldung.startsWith('Fehler') ? 'meldung umbruch' : 'umbruch'} role="status">
            {einrichtungMeldung}
          </p>
        )}
      </div>

      {eingerichtet.length > 0 && (
        <>
          <h3>Eingerichtet</h3>
          <p className="leise klein">
            Von oben nach unten: Ist einer am Limit oder gestört, antwortet automatisch der nächste.
          </p>
        </>
      )}

      {eingerichtet.map((e) => {
        const i = liste.indexOf(e)
        const info = ANBIETER.find((a) => a.id === e.id)!
        const istOffen = offen === e.id
        return (
          <div key={e.id} className={'ki-anbieter' + (e.aktiv ? '' : ' aus')}>
            <div className="ki-kopf">
              <span className="ki-nummer">{eingerichtet.indexOf(e) + 1}</span>
              <div className="ki-name" style={{ cursor: 'default' }}>
                <strong>{info.name}</strong>
                <span className="leise klein">
                  {e.aktiv ? 'eingeschaltet' : 'ausgeschaltet'} · heute {zaehler[e.id] ?? 0}
                  {e.tageslimit > 0 ? ` / ${e.tageslimit}` : ''} Anfragen
                  {e.bildModell.trim() ? ' · versteht Bilder' : ''}
                </span>
              </div>
            </div>
            <div className="knopfgruppe ki-knoepfe">
              <button className="knopf klein-knopf" onClick={() => testen(e.id)}>
                Testen
              </button>
              <button className="knopf klein-knopf" onClick={() => verschieben(i, -1)} disabled={eingerichtet.indexOf(e) === 0}>
                Hoch
              </button>
              <button
                className="knopf klein-knopf"
                onClick={() => verschieben(i, 1)}
                disabled={eingerichtet.indexOf(e) === eingerichtet.length - 1}
              >
                Runter
              </button>
              <button className="knopf klein-knopf" onClick={() => setOffen(istOffen ? null : e.id)} aria-expanded={istOffen}>
                {istOffen ? 'Weniger' : 'Mehr'}
              </button>
            </div>
            {testMeldung[e.id] && <p className="umbruch ki-test-meldung">{testMeldung[e.id]}</p>}

            {istOffen && (
              <div className="ki-details">
                <label className="schalter">
                  <input type="checkbox" checked={e.aktiv} onChange={(ev) => feldAendern(e.id, { aktiv: ev.target.checked })} />
                  Anbieter benutzen
                </label>

                <p className="leise klein">Für Fortgeschrittene – normalerweise musst du hier nichts ändern.</p>

                <label className="feld">
                  Modell für Text {e.automatisch !== false && <span className="leise klein">(automatisch gewählt)</span>}
                  <input
                    value={e.modell}
                    onChange={(ev) => feldAendern(e.id, { modell: ev.target.value, automatisch: false })}
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </label>

                <label className="feld">
                  Modell für Bilder <span className="leise klein">(leer = keine Bilder an diesen Anbieter)</span>
                  <input
                    value={e.bildModell}
                    onChange={(ev) => feldAendern(e.id, { bildModell: ev.target.value, automatisch: false })}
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
                  <button className="knopf" onClick={() => modelleNeu(e.id)}>
                    Modelle automatisch wählen
                  </button>
                  <button className="knopf gefahr" onClick={() => entfernen(e.id)}>
                    Schlüssel löschen
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {fehlend.length > 0 && (
        <>
          <h3>Kostenlose Schlüssel holen</h3>
          <p className="leise klein">
            Je mehr Anbieter eingerichtet sind, desto seltener ist die KI am Limit. Schlüssel kopieren und oben einfügen.
          </p>
          <ul className="ki-holen">
            {fehlend.map((a) => (
              <li key={a.id}>
                <a href={a.schluesselLink} target="_blank" rel="noreferrer">
                  {a.name}
                </a>
                <span className="leise klein"> – {a.hinweis}</span>
              </li>
            ))}
          </ul>
        </>
      )}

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
