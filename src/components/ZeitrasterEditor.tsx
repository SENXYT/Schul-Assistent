import { useEffect, useState } from 'react'
import { db } from '../db/db'
import { inMinuten, ladeRaster, speichereRaster, STANDARD_RASTER, type Zeit } from '../lib/stundenplan'

// Hier stellst du ein, wann bei deiner Schule welche Stunde beginnt und endet.

export default function ZeitrasterEditor() {
  const [raster, setRaster] = useState<Zeit[] | null>(null)
  const [meldung, setMeldung] = useState('')

  useEffect(() => {
    ladeRaster().then(setRaster)
  }, [])

  if (!raster) return null

  function aendern(index: number, feld: keyof Zeit, wert: string) {
    setRaster(raster!.map((z, i) => (i === index ? { ...z, [feld]: wert } : z)))
    setMeldung('')
  }

  function stundeDazu() {
    const letzte = raster![raster!.length - 1]
    // Neue Stunde direkt nach der letzten, gleiche Länge
    const laenge = letzte ? inMinuten(letzte.ende) - inMinuten(letzte.beginn) : 45
    const start = letzte ? inMinuten(letzte.ende) + 5 : 8 * 60
    const alsText = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
    setRaster([...raster!, { beginn: alsText(start), ende: alsText(start + laenge) }])
  }

  async function speichern() {
    // Prüfen: jede Stunde muss vor ihrem Ende beginnen und nach der vorherigen liegen
    for (let i = 0; i < raster!.length; i++) {
      const z = raster![i]
      if (!z.beginn || !z.ende || inMinuten(z.beginn) >= inMinuten(z.ende)) {
        return setMeldung(`Fehler: ${i + 1}. Stunde: Beginn muss vor dem Ende liegen.`)
      }
      if (i > 0 && inMinuten(z.beginn) < inMinuten(raster![i - 1].ende)) {
        return setMeldung(`Fehler: ${i + 1}. Stunde beginnt, bevor die ${i}. Stunde vorbei ist.`)
      }
    }

    // Wurden Stunden entfernt, in denen noch Fächer eingetragen sind?
    const wegfallend = await db.stunden.filter((s) => s.stunde > raster!.length).count()
    if (wegfallend > 0) {
      if (!confirm(`${wegfallend} Einträge im Stundenplan liegen in entfernten Stunden und werden gelöscht. Weiter?`)) return
      await db.stunden.filter((s) => s.stunde > raster!.length).delete()
    }

    await speichereRaster(raster!)
    setMeldung('Gespeichert.')
  }

  return (
    <details className="karte">
      <summary>
        <h2>Uhrzeiten der Stunden</h2>
        <span className="leise klein">Antippen zum Anpassen an deine Schule</span>
      </summary>

      <div className="raster-liste">
        {raster.map((z, i) => (
          <div key={i} className="raster-zeile">
            <span className="raster-nr">{i + 1}.</span>
            <input type="time" aria-label={`${i + 1}. Stunde Beginn`} value={z.beginn} onChange={(e) => aendern(i, 'beginn', e.target.value)} />
            <span>–</span>
            <input type="time" aria-label={`${i + 1}. Stunde Ende`} value={z.ende} onChange={(e) => aendern(i, 'ende', e.target.value)} />
          </div>
        ))}
      </div>

      <div className="knopfgruppe">
        <button className="knopf" onClick={stundeDazu} disabled={raster.length >= 14}>
          Stunde dazu
        </button>
        <button className="knopf" onClick={() => setRaster(raster.slice(0, -1))} disabled={raster.length <= 1}>
          Letzte Stunde weg
        </button>
        <button className="knopf" onClick={() => setRaster(STANDARD_RASTER)}>
          Standard
        </button>
        <button className="knopf haupt" onClick={speichern}>
          Speichern
        </button>
      </div>
      {meldung && <p className="meldung">{meldung}</p>}
    </details>
  )
}
