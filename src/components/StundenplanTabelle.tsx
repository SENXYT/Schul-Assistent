import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { ladeRaster, TAGE, TAGE_KURZ, useJetzt } from '../lib/stundenplan'
import { textFarbe } from '../lib/farben'

// Der Wochen-Stundenplan als Tabelle. Antippen eines Feldes öffnet die Fach-Auswahl.

interface Auswahl {
  tag: number
  stunde: number
}

export default function StundenplanTabelle() {
  const daten = useLiveQuery(async () => ({
    raster: await ladeRaster(),
    stunden: await db.stunden.toArray(),
    faecher: await db.faecher.orderBy('name').toArray(),
  }))
  const { info, jetzt } = useJetzt()
  const [auswahl, setAuswahl] = useState<Auswahl | null>(null)
  const [raum, setRaum] = useState('')
  const [doppel, setDoppel] = useState(false)

  if (!daten) return null
  const { raster, stunden, faecher } = daten
  const fachNachId = new Map(faecher.map((f) => [f.id, f]))
  const heute = jetzt.getDay()

  const finde = (tag: number, stunde: number) => stunden.find((s) => s.tag === tag && s.stunde === stunde)

  function oeffnen(tag: number, stunde: number) {
    setAuswahl({ tag, stunde })
    setRaum(finde(tag, stunde)?.raum ?? '')
    setDoppel(false)
  }

  // Ein Feld belegen (fachId) oder leeren (undefined). Bei Doppelstunde auch die nächste Stunde.
  async function setzen(fachId: number | undefined) {
    if (!auswahl) return
    const felder = [auswahl.stunde]
    if (doppel && auswahl.stunde < raster.length) felder.push(auswahl.stunde + 1)

    await db.transaction('rw', db.stunden, async () => {
      for (const stunde of felder) {
        await db.stunden.where('[tag+stunde]').equals([auswahl.tag, stunde]).delete()
        if (fachId !== undefined) {
          await db.stunden.add({ tag: auswahl.tag, stunde, fachId, raum: raum.trim() || undefined })
        }
      }
    })
    setAuswahl(null)
  }

  const aktuellerEintrag = auswahl ? finde(auswahl.tag, auswahl.stunde) : undefined

  return (
    <section className="karte">
      <h2>Stundenplan</h2>
      {faecher.length === 0 ? (
        <p className="leise">Lege zuerst oben deine Fächer an, dann kannst du sie hier eintragen.</p>
      ) : (
        <p className="leise klein">Tippe auf ein Feld, um ein Fach einzutragen oder zu ändern.</p>
      )}

      <div className="plan-rahmen">
        <table className="plan">
          <thead>
            <tr>
              <th className="plan-zeit-kopf">Std.</th>
              {TAGE_KURZ.map((t, i) => (
                <th key={t} className={heute === i + 1 ? 'heute' : undefined}>
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {raster.map((zeit, index) => {
              const stunde = index + 1
              return (
                <tr key={stunde}>
                  <th className="plan-zeit">
                    <div>{stunde}.</div>
                    <div className="klein leise">{zeit.beginn}</div>
                  </th>
                  {TAGE.map((tagName, t) => {
                    const tag = t + 1
                    const eintrag = finde(tag, stunde)
                    const fach = eintrag ? fachNachId.get(eintrag.fachId) : undefined
                    const laeuft = info?.aktuell && heute === tag && info.aktuell.stunde === stunde
                    return (
                      <td key={tag}>
                        <button
                          className={laeuft ? 'plan-feld laeuft' : 'plan-feld'}
                          style={fach ? { background: fach.farbe, color: textFarbe(fach.farbe) } : undefined}
                          disabled={faecher.length === 0}
                          aria-label={`${tagName}, ${stunde}. Stunde: ${fach ? fach.name : 'frei'}`}
                          onClick={() => oeffnen(tag, stunde)}
                        >
                          {fach ? (
                            <>
                              <span className="plan-fach">{fach.name}</span>
                              {eintrag?.raum && <span className="plan-raum">{eintrag.raum}</span>}
                            </>
                          ) : (
                            <span className="leise">·</span>
                          )}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Auswahl-Fenster, das von unten hereinkommt */}
      {auswahl && (
        <div className="blatt-hintergrund" onClick={() => setAuswahl(null)}>
          <div className="blatt" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h3>
              {TAGE[auswahl.tag - 1]}, {auswahl.stunde}. Stunde
              <span className="leise klein">
                {' '}
                ({raster[auswahl.stunde - 1].beginn}–{raster[auswahl.stunde - 1].ende})
              </span>
            </h3>

            <label className="feld">
              Raum (freiwillig)
              <input value={raum} placeholder="z. B. A104" onChange={(e) => setRaum(e.target.value)} />
            </label>

            {auswahl.stunde < raster.length && (
              <label className="schalter">
                <input type="checkbox" checked={doppel} onChange={(e) => setDoppel(e.target.checked)} />
                Doppelstunde (auch die {auswahl.stunde + 1}. Stunde)
              </label>
            )}

            <div className="fach-wahl">
              {faecher.map((f) => (
                <button
                  key={f.id}
                  className={aktuellerEintrag?.fachId === f.id ? 'fach-knopf gewaehlt' : 'fach-knopf'}
                  style={{ background: f.farbe, color: textFarbe(f.farbe) }}
                  onClick={() => setzen(f.id)}
                >
                  {f.name} <span className="klein">({f.kurs})</span>
                </button>
              ))}
            </div>

            <div className="knopfgruppe">
              {aktuellerEintrag && (
                <button className="knopf gefahr" onClick={() => setzen(undefined)}>
                  🧹 Freistunde (leeren)
                </button>
              )}
              <button className="knopf" onClick={() => setAuswahl(null)}>
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
