import { useEffect, useState } from 'react'
import { ANBIETER, ladeModellListe, modelleFuerAuswahl, waehleModelle, type AnbieterId, type ModellInfo } from '../lib/ki/anbieter'
import {
  cacheLeeren,
  frageKI,
  ladeAnbieterEinstellungen,
  ladeNurKostenlos,
  ladeSchluessel,
  ladeZaehler,
  richteSchluesselEin,
  speichereAnbieterEinstellungen,
  speichereNurKostenlos,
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
  // Modelle, die der Anbieter gerade anbietet (werden beim Aufklappen geladen)
  const [modelle, setModelle] = useState<Partial<Record<AnbieterId, ModellInfo[] | 'laedt' | string>>>({})
  const [nurKostenlos, setNurKostenlos] = useState(true)

  // Alles aus der Datenbank (neu) laden
  async function neuLaden() {
    const l = await ladeAnbieterEinstellungen()
    const s: Partial<Record<AnbieterId, boolean>> = {}
    for (const a of l) s[a.id] = Boolean(await ladeSchluessel(a.id))
    setListe(l)
    setHatSchluessel(s)
    setZaehler(await ladeZaehler())
    setNurKostenlos(await ladeNurKostenlos())
  }

  // Umschalten "nur kostenlose Modelle". Beim Einschalten: wer gerade ein kostenpflichtiges
  // Modell benutzt, bekommt automatisch wieder ein kostenloses.
  async function kostenlosUmschalten(nur: boolean) {
    if (!nur && !confirm('Kostenpflichtige Modelle können echtes Geld kosten, wenn beim Anbieter Zahlungsdaten oder Guthaben hinterlegt sind. Trotzdem anzeigen?')) return
    await speichereNurKostenlos(nur)
    setNurKostenlos(nur)
    if (nur) {
      for (const e of liste) {
        if (!hatSchluessel[e.id]) continue
        try {
          const alle = await ladeModellListe(e.id, await ladeSchluessel(e.id))
          const frei = new Set(alle.filter((m) => m.kostenlos).map((m) => m.id))
          if (!frei.has(e.modell) || (e.bildModell && !frei.has(e.bildModell))) await waehleModelleNeu(e.id)
        } catch {
          /* kein Netz: beim nächsten Mal */
        }
      }
      await neuLaden()
    }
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

  // Aufklappen: aktuelle Modell-Liste beim Anbieter abfragen
  async function aufklappen(id: AnbieterId) {
    if (offen === id) return setOffen(null)
    setOffen(id)
    if (Array.isArray(modelle[id])) return
    setModelle((m) => ({ ...m, [id]: 'laedt' }))
    try {
      const liste = await ladeModellListe(id, await ladeSchluessel(id), AbortSignal.timeout(20000))
      setModelle((m) => ({ ...m, [id]: modelleFuerAuswahl(id, liste) }))
    } catch (f) {
      setModelle((m) => ({ ...m, [id]: 'Fehler: Modell-Liste konnte nicht geladen werden (' + (f as Error).message + ')' }))
    }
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
                <span className="leise klein umbruch">Modell: {e.modell || 'keins'}</span>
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
              <button className="knopf klein-knopf" onClick={() => aufklappen(e.id)} aria-expanded={istOffen}>
                {istOffen ? 'Zuklappen' : 'Modelle wählen'}
              </button>
            </div>
            {testMeldung[e.id] && <p className="umbruch ki-test-meldung">{testMeldung[e.id]}</p>}

            {istOffen && (
              <div className="ki-details">
                <label className="schalter">
                  <input type="checkbox" checked={e.aktiv} onChange={(ev) => feldAendern(e.id, { aktiv: ev.target.checked })} />
                  Anbieter benutzen
                </label>

                <ModellAuswahl
                  einstellung={e}
                  modelle={modelle[e.id]}
                  nurKostenlos={nurKostenlos}
                  aendern={(feld) => feldAendern(e.id, feld)}
                  automatisch={() => modelleNeu(e.id)}
                />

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

      <label className="schalter">
        <input type="checkbox" checked={nurKostenlos} onChange={(ev) => kostenlosUmschalten(ev.target.checked)} />
        Nur kostenlose Modelle anbieten (empfohlen)
      </label>
      <p className="leise klein">
        {nurKostenlos
          ? 'Die App zeigt und benutzt nur Modelle, die im Gratis-Tarif der Anbieter enthalten sind. So kann nie Geld verbraucht werden.'
          : 'Achtung: Es werden auch kostenpflichtige Modelle angezeigt (markiert mit „kostet Geld“).'}
      </p>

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

// ---------- Auswahl der Modelle (aus der aktuellen Liste des Anbieters) ----------

const AUTO = '__automatisch__'
const KEINE = '__keine__'

interface AuswahlProps {
  einstellung: AnbieterEinstellung
  modelle: ModellInfo[] | 'laedt' | string | undefined
  nurKostenlos: boolean
  aendern: (feld: Partial<AnbieterEinstellung>) => void
  automatisch: () => void
}

function ModellAuswahl({ einstellung: e, modelle: alleModelle, nurKostenlos, aendern, automatisch }: AuswahlProps) {
  if (alleModelle === undefined || alleModelle === 'laedt') return <p className="leise">Lade die aktuellen Modelle des Anbieters …</p>
  if (typeof alleModelle === 'string') return <p className="meldung umbruch">{alleModelle}</p>
  const modelle = nurKostenlos ? alleModelle.filter((m) => m.kostenlos) : alleModelle
  const kostet = (m: ModellInfo) => (m.kostenlos ? '' : ' – kostet Geld')

  const auto = e.automatisch !== false
  // Was "Automatisch" gerade nehmen würde (immer ein kostenloses, wenn es eins gibt)
  const frei = alleModelle.filter((m) => m.kostenlos)
  const empfohlen = waehleModelle(e.id, frei.length ? frei : modelle)
  const mitBild = modelle.filter((m) => m.bild)
  // Falls das eingetragene Modell nicht (mehr) in der Liste steht, trotzdem anzeigen
  const fehlt = (id: string, liste: ModellInfo[]) => id && !liste.some((m) => m.id === id)

  return (
    <>
      <label className="feld">
        Modell für Text
        <select
          value={auto ? AUTO : e.modell}
          onChange={(ev) => (ev.target.value === AUTO ? automatisch() : aendern({ modell: ev.target.value, automatisch: false }))}
        >
          <option value={AUTO}>Automatisch (empfohlen) – {empfohlen.modell || 'keins'}</option>
          {!auto && fehlt(e.modell, modelle) && <option value={e.modell}>{e.modell} (nicht mehr angeboten)</option>}
          {modelle.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
              {m.id === empfohlen.modell ? ' – empfohlen' : ''}
              {kostet(m)}
            </option>
          ))}
        </select>
      </label>

      <label className="feld">
        Modell für Bilder (Screenshots)
        <select
          value={auto ? AUTO : e.bildModell.trim() ? e.bildModell : KEINE}
          onChange={(ev) => {
            const v = ev.target.value
            if (v === AUTO) automatisch()
            else aendern({ bildModell: v === KEINE ? '' : v, automatisch: false })
          }}
        >
          <option value={AUTO}>Automatisch (empfohlen) – {empfohlen.bildModell || 'keine Bilder'}</option>
          <option value={KEINE}>Keine Bilder an diesen Anbieter</option>
          {!auto && fehlt(e.bildModell, mitBild) && <option value={e.bildModell}>{e.bildModell} (nicht in der Liste)</option>}
          {mitBild.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id}
              {kostet(m)}
            </option>
          ))}
        </select>
      </label>
      <p className="leise klein">
        Die Liste kommt direkt vom Anbieter und ist damit immer aktuell
        {nurKostenlos ? ` – es stehen nur die ${modelle.length} kostenlosen Modelle drin` : ''}. „Automatisch“ wählt ein schnelles Modell mit
        großzügigem Gratis-Limit und wechselt selbst, wenn es verschwindet.
      </p>
    </>
  )
}
