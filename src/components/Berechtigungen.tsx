import { useEffect, useState } from 'react'
import { db } from '../db/db'
import {
  ablageErlauben,
  ablageStand,
  mikrofonErlauben,
  mikrofonStand,
  speicherErlauben,
  speicherStand,
  wiederErlaubenHilfe,
  type Stand,
} from '../lib/berechtigungen'

// Liste der Berechtigungen mit Stand und "Erlauben"-Knopf.
// Wird in den Einstellungen gezeigt und beim ersten Start auf der Startseite.

export const EINSTELLUNG_GEFRAGT = 'berechtigungenGefragt'

interface Eintrag {
  id: 'mikrofon' | 'speicher' | 'ablage'
  name: string
  wofuer: string
  stand: () => Promise<Stand>
  erlauben: () => Promise<Stand>
}

const EINTRAEGE: Eintrag[] = [
  { id: 'mikrofon', name: 'Mikrofon', wofuer: 'für die Spracheingabe', stand: mikrofonStand, erlauben: mikrofonErlauben },
  {
    id: 'speicher',
    name: 'Dauerhafter Speicher',
    wofuer: 'damit der Browser deine Mitschriften nie von selbst löscht',
    stand: speicherStand,
    erlauben: speicherErlauben,
  },
  {
    id: 'ablage',
    name: 'Zwischenablage',
    wofuer: 'um kopierte Screenshots einzufügen',
    stand: ablageStand,
    erlauben: ablageErlauben,
  },
]

const STAND_TEXT: Record<Stand, string> = {
  erlaubt: 'erlaubt',
  abgelehnt: 'abgelehnt',
  offen: 'noch nicht erlaubt',
  unbekannt: 'unbekannt',
  'geht-nicht': 'auf diesem Gerät nicht nötig oder nicht möglich',
}

// Wartet höchstens 30 Sekunden auf die Antwort im Browser-Fenster (sonst hängt der Knopf)
function mitFrist(p: Promise<Stand>): Promise<Stand> {
  return Promise.race([p, new Promise<Stand>((fertig) => setTimeout(() => fertig('offen'), 30000))])
}

// Fragt alle noch offenen Berechtigungen nacheinander ab
export async function alleErlauben(): Promise<void> {
  await db.einstellungen.put({ schluessel: EINSTELLUNG_GEFRAGT, wert: true })
  for (const e of EINTRAEGE) {
    const s = await e.stand()
    if (s === 'offen' || s === 'unbekannt') await mitFrist(e.erlauben())
  }
}

// Sind noch Berechtigungen offen? (für die Karte auf der Startseite)
export async function nochOffen(): Promise<boolean> {
  if ((await db.einstellungen.get(EINSTELLUNG_GEFRAGT))?.wert) return false
  for (const e of EINTRAEGE) {
    const s = await e.stand()
    if (s === 'offen' || s === 'unbekannt') return true
  }
  return false
}

export default function Berechtigungen({ fertig }: { fertig?: () => void }) {
  const [staende, setStaende] = useState<Partial<Record<Eintrag['id'], Stand>>>({})
  const [laeuft, setLaeuft] = useState(false)

  async function neuLaden() {
    const neu: Partial<Record<Eintrag['id'], Stand>> = {}
    for (const e of EINTRAEGE) neu[e.id] = await e.stand()
    setStaende(neu)
  }

  useEffect(() => {
    neuLaden()
  }, [])

  async function einzeln(e: Eintrag) {
    setLaeuft(true)
    const ergebnis = await mitFrist(e.erlauben())
    const jetzt = await e.stand()
    // Kennt der Browser die Abfrage nicht (ältere Safari), zählt das Ergebnis des Fragens
    setStaende((alt) => ({ ...alt, [e.id]: jetzt === 'unbekannt' ? ergebnis : jetzt }))
    setLaeuft(false)
  }

  async function alle() {
    setLaeuft(true)
    await alleErlauben()
    await neuLaden()
    setLaeuft(false)
    fertig?.()
  }

  const sichtbar = EINTRAEGE.filter((e) => staende[e.id] !== 'geht-nicht')
  const offen = sichtbar.some((e) => staende[e.id] === 'offen' || staende[e.id] === 'unbekannt')
  const abgelehnt = sichtbar.filter((e) => staende[e.id] === 'abgelehnt')

  return (
    <div className="abschnitt">
      <ul className="termin-liste">
        {sichtbar.map((e) => {
          const s = staende[e.id]
          return (
            <li key={e.id} className="termin-zeile ohne-haken">
              <div className="termin-text">
                <div>
                  <strong>{e.name}</strong> <span className="leise klein">– {e.wofuer}</span>
                </div>
                <div className={`klein ${s === 'abgelehnt' ? 'warnung' : 'leise'}`}>{s ? STAND_TEXT[s] : 'prüfe …'}</div>
              </div>
              {(s === 'offen' || s === 'unbekannt') && (
                <button className="knopf klein-knopf" onClick={() => einzeln(e)} disabled={laeuft}>
                  Erlauben
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {offen && (
        <div className="knopfgruppe">
          <button className="knopf haupt" onClick={alle} disabled={laeuft}>
            {laeuft ? 'Frage nach …' : 'Alle erlauben'}
          </button>
        </div>
      )}
      <p className="leise klein">
        Der Browser zeigt dafür jeweils ein kleines Fenster. Beim Mikrofon wird dabei nichts aufgenommen – es wird nur die
        Erlaubnis eingeholt. Aufgenommen wird nur, wenn du selbst auf „Spracheingabe starten“ tippst. Den dauerhaften
        Speicher vergibt Chrome selbst – meist erst, wenn die App auf dem Startbildschirm liegt und öfter benutzt wird.
      </p>
      {abgelehnt.map((e) => (
        <p key={e.id} className="meldung">
          {e.name} wurde abgelehnt. {wiederErlaubenHilfe(e.name)}
        </p>
      ))}
    </div>
  )
}
