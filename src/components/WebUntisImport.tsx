import { useRef, useState } from 'react'
import { db, type Fach } from '../db/db'
import { speichereRaster } from '../lib/stundenplan'
import { baueWochenplan, leseIcs, type UntisPlan } from '../lib/webuntis'
import { FACH_FARBEN } from '../lib/farben'

// Stundenplan aus einer WebUntis-Kalenderdatei (.ics) übernehmen.
// Danach wählst du aus, für welche Fächer du die App nutzen willst.

interface Zuordnung {
  titel: string // so heißt das Fach in WebUntis
  name: string // so soll es in der App heißen (änderbar)
  kurs: 'GK' | 'LK'
  nutzen: boolean
}

export default function WebUntisImport() {
  const dateiFeld = useRef<HTMLInputElement>(null)
  const [plan, setPlan] = useState<UntisPlan | null>(null)
  const [liste, setListe] = useState<Zuordnung[]>([])
  const [meldung, setMeldung] = useState('')

  async function dateiGewaehlt(e: React.ChangeEvent<HTMLInputElement>) {
    const datei = e.target.files?.[0]
    e.target.value = ''
    if (!datei) return
    setMeldung('')
    const neu = baueWochenplan(leseIcs(await datei.text()))
    if (neu.stunden.length === 0) {
      setPlan(null)
      return setMeldung('In der Datei wurden keine Unterrichtsstunden gefunden. Ist es die Kalenderdatei aus WebUntis?')
    }
    // Schon vorhandene Fächer mit gleichem Namen wiedererkennen
    const vorhanden = await db.faecher.toArray()
    setListe(
      neu.titel.map((titel) => {
        const fach = vorhanden.find((f) => f.name.toLowerCase() === titel.toLowerCase())
        return {
          titel,
          name: fach?.name ?? titel,
          kurs: fach?.kurs ?? (/\bLK\b|-L\d/i.test(titel) ? 'LK' : 'GK'),
          nutzen: fach ? fach.nutzen !== false : true,
        }
      }),
    )
    setPlan(neu)
  }

  function aendern(index: number, teil: Partial<Zuordnung>) {
    setListe(liste.map((z, i) => (i === index ? { ...z, ...teil } : z)))
  }

  async function uebernehmen() {
    if (!plan) return
    if (liste.some((z) => !z.name.trim())) return setMeldung('Bitte gib jedem Fach einen Namen.')
    if (!confirm('Dein bisheriger Stundenplan und die Uhrzeiten werden ersetzt. Deine Fächer, Notizen und Karten bleiben. Fortfahren?')) return

    await db.transaction('rw', [db.faecher, db.stunden, db.einstellungen], async () => {
      const faecher = await db.faecher.toArray()
      const idNachTitel = new Map<string, number>()

      for (const z of liste) {
        const name = z.name.trim()
        let fach: Fach | undefined = faecher.find((f) => f.name.toLowerCase() === name.toLowerCase())
        if (fach) {
          await db.faecher.update(fach.id!, { kurs: z.kurs, nutzen: z.nutzen })
        } else {
          const benutzt = new Set(faecher.map((f) => f.farbe))
          const farbe = FACH_FARBEN.find((f) => !benutzt.has(f)) ?? FACH_FARBEN[faecher.length % FACH_FARBEN.length]
          fach = { name, farbe, kurs: z.kurs, nutzen: z.nutzen }
          fach.id = await db.faecher.add(fach)
          faecher.push(fach)
        }
        idNachTitel.set(z.titel, fach.id!)
      }

      await db.stunden.clear()
      await db.stunden.bulkAdd(
        plan.stunden.map((s) => ({ tag: s.tag, stunde: s.stunde, fachId: idNachTitel.get(s.titel)!, raum: s.raum || undefined })),
      )
      await speichereRaster(plan.raster)
    })

    setMeldung(`Übernommen: ${plan.stunden.length} Stunden, ${liste.filter((z) => z.nutzen).length} Fächer für die App ausgewählt.`)
    setPlan(null)
  }

  return (
    <details className="karte">
      <summary>
        <h2>Aus WebUntis übernehmen</h2>
        <span className="leise klein">Stundenplan als Kalenderdatei einlesen</span>
      </summary>

      <div className="abschnitt">
        <p>So bekommst du die Datei:</p>
        <ol className="anleitung">
          <li>WebUntis im Browser öffnen (nicht in der Untis-App) und anmelden.</li>
          <li>Oben rechts bzw. unten links auf deinen Namen tippen, so kommst du zu deinem Profil.</li>
          <li>Dort den Reiter „Freigaben“ öffnen und bei „Zugriff über iCal“ den Link erzeugen bzw. öffnen.</li>
          <li>Den Link im Browser öffnen: Die Kalenderdatei (.ics) wird heruntergeladen.</li>
          <li>Hier unten die Datei auswählen.</li>
        </ol>
        <p className="leise klein">
          Manche Schulen bieten stattdessen in der Stundenplan-Ansicht ein Export-Symbol („iCal“). Gibt es beides nicht,
          hat deine Schule den Export abgeschaltet – dann trag den Plan unten von Hand ein.
        </p>

        <div className="knopfgruppe">
          <button className="knopf" onClick={() => dateiFeld.current?.click()}>
            Kalenderdatei wählen …
          </button>
          <input ref={dateiFeld} type="file" accept=".ics,text/calendar" hidden onChange={dateiGewaehlt} />
        </div>

        {plan && (
          <div className="abschnitt">
            <p>
              Gefunden: {plan.stunden.length} Stunden pro Woche, {plan.raster.length} Stunden am Tag (
              {plan.raster[0].beginn}–{plan.raster[plan.raster.length - 1].ende} Uhr).
            </p>
            <p>
              <strong>Für welche Fächer willst du die App nutzen?</strong>
              <br />
              <span className="leise klein">
                Nicht angehakte Fächer bleiben im Stundenplan sichtbar, werden aber sonst nirgends angeboten.
              </span>
            </p>
            <table className="tabelle">
              <thead>
                <tr>
                  <th>Nutzen</th>
                  <th>WebUntis</th>
                  <th>Name in der App</th>
                  <th>Kurs</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((z, i) => (
                  <tr key={z.titel} className={z.nutzen ? undefined : 'gedimmt'}>
                    <td>
                      <input
                        type="checkbox"
                        className="haken"
                        aria-label={`${z.titel} in der App nutzen`}
                        checked={z.nutzen}
                        onChange={(e) => aendern(i, { nutzen: e.target.checked })}
                      />
                    </td>
                    <td>{z.titel}</td>
                    <td>
                      <input value={z.name} aria-label={`Name für ${z.titel}`} onChange={(e) => aendern(i, { name: e.target.value })} />
                    </td>
                    <td>
                      <button className="knopf klein-knopf" onClick={() => aendern(i, { kurs: z.kurs === 'GK' ? 'LK' : 'GK' })}>
                        {z.kurs}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="knopfgruppe">
              <button className="knopf haupt" onClick={uebernehmen}>
                Stundenplan übernehmen
              </button>
              <button className="knopf" onClick={() => setPlan(null)}>
                Abbrechen
              </button>
            </div>
          </div>
        )}

        {meldung && <p className="meldung">{meldung}</p>}
      </div>
    </details>
  )
}
