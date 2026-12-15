import { useState } from 'react'
import { meinenPlanEinfuegen } from '../lib/meinPlan'

// Knopf, um den persönlichen Stundenplan (Gymnasium Lindlar) erneut einzufügen,
// z. B. wenn du ihn aus Versehen verändert oder gelöscht hast.

export default function MeinPlanKarte() {
  const [meldung, setMeldung] = useState('')

  async function einfuegen() {
    if (!confirm('Deinen Stundenplan und die Uhrzeiten neu einfügen? Der jetzige Stundenplan wird ersetzt. Fächer und Mitschriften bleiben.')) return
    try {
      await meinenPlanEinfuegen()
      setMeldung('Stundenplan und Uhrzeiten wurden eingefügt.')
    } catch (f) {
      setMeldung('Fehler: ' + (f as Error).message)
    }
  }

  return (
    <details className="karte">
      <summary>
        <h2>Mein Stundenplan</h2>
      </summary>
      <p className="leise klein">
        Dein fester Stundenplan (ohne Vertretungen und Ausfälle) mit den Uhrzeiten deiner Schule (1. Stunde 07:35) ist schon
        eingefügt. Hier kannst du ihn bei Bedarf wiederherstellen.
      </p>
      <div className="knopfgruppe">
        <button className="knopf" onClick={einfuegen}>
          Stundenplan wiederherstellen
        </button>
      </div>
      {meldung && <p className="meldung">{meldung}</p>}
    </details>
  )
}
