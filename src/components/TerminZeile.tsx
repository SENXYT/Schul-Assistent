import { Link } from 'react-router-dom'
import { db, type Fach, type Termin } from '../db/db'
import { datumSchoen } from '../lib/notizen'
import { artName, tageBis, wannText } from '../lib/termine'

// Eine Zeile in der Termin-Liste: Haken zum Abhaken, Titel, Fach, Fälligkeit.

interface Props {
  termin: Termin
  fach?: Fach
  aendern?: (t: Termin) => void // fehlt = kein "Ändern"-Knopf (z. B. auf der Startseite)
}

export default function TerminZeile({ termin: t, fach, aendern }: Props) {
  const ueberfaellig = !t.erledigt && tageBis(t.datum) < 0
  return (
    <li className={`termin-zeile ${t.erledigt ? 'gedimmt' : ''}`} style={{ borderLeftColor: fach?.farbe ?? 'var(--rand)' }}>
      <label className="termin-haken">
        <input
          type="checkbox"
          className="haken"
          checked={t.erledigt}
          onChange={(e) => db.termine.update(t.id!, { erledigt: e.target.checked })}
          aria-label={t.erledigt ? 'Als offen markieren' : 'Als erledigt markieren'}
        />
      </label>
      <div className="termin-text">
        <div className={t.erledigt ? 'durchgestrichen' : ''}>
          {t.art === 'klausur' && <strong>Klausur: </strong>}
          {t.titel}
        </div>
        {t.notiz && <div className="klein umbruch">{t.notiz}</div>}
        <div className="leise klein">
          {fach ? fach.name : 'Ohne Fach'}
          {t.art === 'sonstiges' && ` · ${artName(t.art)}`} · {datumSchoen(t.datum)}
          {!t.erledigt && (
            <span className={ueberfaellig ? 'warnung' : ''}> · {wannText(t.datum)}</span>
          )}
        </div>
      </div>
      {t.art === 'klausur' && (
        <Link to={`/klausuren/${t.id}`} className="knopf klein-knopf link-knopf">
          Lernplan
        </Link>
      )}
      {aendern && (
        <button className="knopf klein-knopf" onClick={() => aendern(t)}>
          Ändern
        </button>
      )}
    </li>
  )
}
