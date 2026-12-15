import { Link } from 'react-router-dom'
import { inMinuten, useJetzt, type PlanEintrag } from '../lib/stundenplan'
import { wirdGenutzt } from '../db/db'

// Zeigt, welches Fach gerade dran ist und was als Nächstes kommt.

function FachChip({ eintrag }: { eintrag: PlanEintrag }) {
  return (
    <span className="fach-chip">
      <span className="farbpunkt" style={{ background: eintrag.fach.farbe }} aria-hidden="true" />
      {eintrag.fach.name}
      {!wirdGenutzt(eintrag.fach) && <span className="leise klein"> (nicht in der App)</span>}
    </span>
  )
}

function Ort({ eintrag }: { eintrag: PlanEintrag }) {
  return (
    <span className="leise">
      {' '}
      {eintrag.stunde}. Stunde, {eintrag.zeit.beginn}–{eintrag.zeit.ende}
      {eintrag.raum ? `, Raum ${eintrag.raum}` : ''}
    </span>
  )
}

export default function JetztKarte() {
  const { info, jetzt } = useJetzt()
  if (!info) return null

  const minuten = jetzt.getHours() * 60 + jetzt.getMinutes()
  const nochMin = (bis: string) => inMinuten(bis) - minuten

  return (
    <section className="karte jetzt-karte">
      <h2>Jetzt</h2>

      {info.status === 'wochenende' && <p>Wochenende – kein Unterricht.</p>}

      {info.status !== 'wochenende' && info.heute.length === 0 && (
        <p>
          Heute steht nichts im Stundenplan. <Link to="/faecher">Stundenplan eintragen</Link>
        </p>
      )}

      {info.aktuell && (
        <p>
          <FachChip eintrag={info.aktuell} />
          <Ort eintrag={info.aktuell} />
          <br />
          <span className="klein">noch {nochMin(info.aktuell.zeit.ende)} Min.</span>
        </p>
      )}

      {!info.aktuell && info.status === 'pause' && <p>Gerade Pause oder Freistunde.</p>}
      {!info.aktuell && info.status === 'schluss' && info.heute.length > 0 && <p>Für heute ist Schluss.</p>}

      {info.naechste && (
        <p>
          <span className="leise">Danach: </span>
          <FachChip eintrag={info.naechste} />
          <Ort eintrag={info.naechste} />
          {!info.aktuell && <span className="klein"> · in {nochMin(info.naechste.zeit.beginn)} Min.</span>}
        </p>
      )}
    </section>
  )
}
