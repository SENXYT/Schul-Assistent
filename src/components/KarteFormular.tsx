import { useState } from 'react'
import { db, type Fach, type Karte } from '../db/db'
import { neueKarte } from '../lib/lernkarten'

// Eine Lernkarte anlegen oder ändern.

interface Props {
  faecher: Fach[] // angebotene Fächer (nur genutzte)
  karte?: Karte // fehlt = neue Karte
  startFach?: number | null
  fertig: () => void
}

export default function KarteFormular({ faecher, karte, startFach, fertig }: Props) {
  const [fachId, setFachId] = useState<number | null>(karte?.fachId ?? startFach ?? faecher[0]?.id ?? null)
  const [vorne, setVorne] = useState(karte?.vorderseite ?? '')
  const [hinten, setHinten] = useState(karte?.rueckseite ?? '')
  const [meldung, setMeldung] = useState('')

  async function speichern() {
    if (!fachId) return setMeldung('Fehler: Bitte ein Fach wählen.')
    if (!vorne.trim() || !hinten.trim()) return setMeldung('Fehler: Bitte Vorder- und Rückseite ausfüllen.')
    if (karte) {
      await db.karten.update(karte.id!, { fachId, vorderseite: vorne.trim(), rueckseite: hinten.trim() })
      fertig()
    } else {
      await neueKarte(fachId, vorne, hinten)
      // Gleich die nächste Karte schreiben können, Fach bleibt
      setVorne('')
      setHinten('')
      setMeldung('Karte gespeichert. Du kannst gleich die nächste schreiben.')
    }
  }

  async function loeschen() {
    if (!karte || !confirm('Diese Lernkarte löschen?')) return
    await db.karten.delete(karte.id!)
    fertig()
  }

  return (
    <div className="abschnitt">
      <div className="fach-wahl">
        {faecher.map((f) => (
          <button
            key={f.id}
            className={`fach-knopf ${f.id === fachId ? 'gewaehlt' : ''}`}
            style={{ borderLeftColor: f.farbe }}
            onClick={() => setFachId(f.id!)}
          >
            {f.name}
          </button>
        ))}
      </div>
      <label className="feld">
        Vorderseite (Frage)
        <textarea rows={2} value={vorne} onChange={(e) => setVorne(e.target.value)} placeholder="z. B. Was besagt der Satz des Pythagoras?" />
      </label>
      <label className="feld">
        Rückseite (Antwort)
        <textarea rows={3} value={hinten} onChange={(e) => setHinten(e.target.value)} placeholder="Formeln mit $a^2+b^2=c^2$" />
      </label>
      <div className="knopfgruppe" style={{ marginTop: 0 }}>
        <button className="knopf haupt" onClick={speichern}>
          {karte ? 'Speichern' : 'Karte anlegen'}
        </button>
        <button className="knopf" onClick={fertig}>
          {karte ? 'Abbrechen' : 'Schließen'}
        </button>
        {karte && (
          <button className="knopf gefahr" onClick={loeschen}>
            Löschen
          </button>
        )}
      </div>
      {meldung && <p className="meldung">{meldung}</p>}
    </div>
  )
}
