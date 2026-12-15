import { Fragment, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { datumSchoen, notizTitel } from '../lib/notizen'
import { artName } from '../lib/termine'

// Globale Suche: durchsucht Mitschriften, Termine, Lernkarten und Fächer auf einmal.
// Mehrere Wörter = alle müssen vorkommen (in beliebiger Reihenfolge). Groß/klein egal.
// Der Suchbegriff steht in der Adresse (#/suche?q=…), so bleibt er beim Zurückgehen erhalten.

// Für den Vergleich: klein schreiben (Umlaute bleiben, "ß" passt also nur zu "ß")
const norm = (s: string) => s.toLocaleLowerCase('de')

function passt(text: string, woerter: string[]): boolean {
  const t = norm(text)
  return woerter.every((w) => t.includes(w))
}

// Ausschnitt rund um den ersten Treffer, damit man sieht, wo das Wort steht
function ausschnitt(text: string, woerter: string[], laenge = 160): string {
  // Markdown-Zeichen (#, **, $ …) weglassen, damit der Ausschnitt gut lesbar ist
  const flach = text.replace(/[#*_`>$]+/g, '').replace(/\s+/g, ' ').trim()
  const t = norm(flach)
  const pos = Math.min(...woerter.map((w) => t.indexOf(w)).filter((p) => p >= 0), Infinity)
  if (pos === Infinity || flach.length <= laenge) return flach.slice(0, laenge)
  const start = Math.max(0, pos - 50)
  return (start > 0 ? '… ' : '') + flach.slice(start, start + laenge) + (start + laenge < flach.length ? ' …' : '')
}

// Treffer im Text hervorheben (<mark>)
function markiert(text: string, woerter: string[]): ReactNode {
  if (woerter.length === 0) return text
  const muster = new RegExp(`(${woerter.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(muster).map((teil, i) => (i % 2 === 1 ? <mark key={i}>{teil}</mark> : <Fragment key={i}>{teil}</Fragment>))
}

export default function Suche() {
  const [parameter, setParameter] = useSearchParams()
  const q = parameter.get('q') ?? ''
  const woerter = norm(q).split(/\s+/).filter(Boolean)

  const daten = useLiveQuery(async () => ({
    notizen: await db.notizen.toArray(),
    termine: await db.termine.toArray(),
    karten: await db.karten.toArray(),
    faecher: await db.faecher.toArray(),
  }))

  const fachNachId = new Map((daten?.faecher ?? []).map((f) => [f.id, f]))
  const fachName = (id?: number) => (id !== undefined ? fachNachId.get(id)?.name ?? '' : '')

  const aktiv = woerter.length > 0 && daten
  // Fachname zählt mit: "Mathe Ableitung" findet Mathe-Mitschriften zum Thema Ableitung
  const notizen = aktiv
    ? daten.notizen
        .filter((n) => passt(`${n.titel} ${n.text} ${fachName(n.fachId)}`, woerter))
        .sort((a, b) => b.datum.localeCompare(a.datum))
    : []
  const termine = aktiv
    ? daten.termine
        .filter((t) => passt(`${t.titel} ${t.notiz ?? ''} ${artName(t.art)} ${fachName(t.fachId)}`, woerter))
        .sort((a, b) => b.datum.localeCompare(a.datum))
    : []
  const karten = aktiv ? daten.karten.filter((k) => passt(`${k.vorderseite} ${k.rueckseite} ${fachName(k.fachId)}`, woerter)) : []
  const faecher = aktiv ? daten.faecher.filter((f) => passt(f.name, woerter)) : []
  const anzahl = notizen.length + termine.length + karten.length + faecher.length

  return (
    <div className="seite">
      <h1>Suche</h1>

      <input
        type="search"
        placeholder="Suchen in Mitschriften, Terminen, Lernkarten …"
        value={q}
        autoFocus
        onChange={(e) => setParameter(e.target.value ? { q: e.target.value } : {}, { replace: true })}
        aria-label="Suchbegriff"
      />

      {!aktiv && <p className="leise">Gib ein Wort ein, z. B. ein Thema, einen Fachbegriff oder ein Fach.</p>}
      {aktiv && anzahl === 0 && <p className="leise">Nichts gefunden.</p>}

      {notizen.length > 0 && (
        <section className="karte">
          <h2>Mitschriften ({notizen.length})</h2>
          <ul className="notiz-liste">
            {notizen.slice(0, 50).map((n) => (
              <li key={n.id}>
                <Link
                  to={`/notizen/${n.id}`}
                  className="notiz-zeile"
                  style={{ borderLeftColor: fachNachId.get(n.fachId)?.farbe ?? 'var(--rand)' }}
                >
                  <span className="notiz-titel">{markiert(notizTitel(n), woerter)}</span>
                  {n.text.trim() && <span className="klein">{markiert(ausschnitt(n.text, woerter), woerter)}</span>}
                  <span className="leise klein">
                    {fachName(n.fachId) || 'Fach gelöscht'} · {datumSchoen(n.datum)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {notizen.length > 50 && <p className="leise klein">Nur die neuesten 50 werden gezeigt. Gib mehr Wörter ein.</p>}
        </section>
      )}

      {termine.length > 0 && (
        <section className="karte">
          <h2>Termine ({termine.length})</h2>
          <ul className="notiz-liste">
            {termine.slice(0, 50).map((t) => (
              <li key={t.id}>
                <Link
                  to="/termine"
                  className={`notiz-zeile ${t.erledigt ? 'gedimmt' : ''}`}
                  style={{ borderLeftColor: fachNachId.get(t.fachId)?.farbe ?? 'var(--rand)' }}
                >
                  <span className="notiz-titel">{markiert(t.titel, woerter)}</span>
                  {t.notiz && <span className="klein">{markiert(ausschnitt(t.notiz, woerter), woerter)}</span>}
                  <span className="leise klein">
                    {artName(t.art)} · {fachName(t.fachId) || 'Ohne Fach'} · {datumSchoen(t.datum)}
                    {t.erledigt ? ' · erledigt' : ''}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {karten.length > 0 && (
        <section className="karte">
          <h2>Lernkarten ({karten.length})</h2>
          <ul className="notiz-liste">
            {karten.slice(0, 50).map((k) => (
              <li key={k.id}>
                <Link
                  to="/lernen"
                  className="notiz-zeile"
                  style={{ borderLeftColor: fachNachId.get(k.fachId)?.farbe ?? 'var(--rand)' }}
                >
                  <span className="notiz-titel">{markiert(ausschnitt(k.vorderseite, woerter, 100), woerter)}</span>
                  <span className="klein">{markiert(ausschnitt(k.rueckseite, woerter), woerter)}</span>
                  <span className="leise klein">{fachName(k.fachId) || 'Fach gelöscht'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {faecher.length > 0 && (
        <section className="karte">
          <h2>Fächer ({faecher.length})</h2>
          <ul className="notiz-liste">
            {faecher.map((f) => (
              <li key={f.id}>
                <Link to="/faecher" className="notiz-zeile" style={{ borderLeftColor: f.farbe }}>
                  <span className="notiz-titel">{markiert(f.name, woerter)}</span>
                  <span className="leise klein">{f.kurs === 'LK' ? 'Leistungskurs' : 'Grundkurs'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
