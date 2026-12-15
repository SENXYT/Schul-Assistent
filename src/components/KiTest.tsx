import { useRef, useState } from 'react'
import { frageKI, type KiErgebnis } from '../lib/ki/router'
import { verkleinereBild } from '../lib/ki/bild'
import type { Bild } from '../lib/ki/anbieter'
import Markdown from './Markdown'

// Kleines Testfeld: Frage (optional mit Bild) stellen und Antwort ansehen.
// Damit kannst du prüfen, ob Router, Formeln und Bilder funktionieren.

export default function KiTest() {
  const [frage, setFrage] = useState('Erkläre kurz die Ableitung von $f(x)=x^2$.')
  const [bild, setBild] = useState<Bild | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [ergebnis, setErgebnis] = useState<KiErgebnis | null>(null)
  const [fehler, setFehler] = useState('')
  const bildFeld = useRef<HTMLInputElement>(null)

  async function bildWaehlen(e: React.ChangeEvent<HTMLInputElement>) {
    const datei = e.target.files?.[0]
    e.target.value = ''
    if (!datei) return
    try {
      setBild(await verkleinereBild(datei))
    } catch (f) {
      setFehler((f as Error).message)
    }
  }

  async function fragen() {
    if (!frage.trim() || laedt) return
    setLaedt(true)
    setFehler('')
    setErgebnis(null)
    try {
      setErgebnis(
        await frageKI({
          system: 'Du bist ein freundlicher Lernassistent für die Oberstufe in NRW. Antworte auf Deutsch. Formeln in LaTeX mit $…$.',
          nachrichten: [{ rolle: 'user', text: frage }],
          bild: bild ?? undefined,
        }),
      )
    } catch (f) {
      setFehler((f as Error).message)
    }
    setLaedt(false)
  }

  return (
    <div className="ki-test">
      <textarea value={frage} onChange={(e) => setFrage(e.target.value)} rows={3} placeholder="Deine Frage …" />
      <div className="knopfgruppe">
        <button className="knopf haupt" onClick={fragen} disabled={laedt}>
          {laedt ? 'Denke nach …' : 'Fragen'}
        </button>
        <button className="knopf" onClick={() => bildFeld.current?.click()}>
          {bild ? 'Anderes Bild' : 'Bild dazu'}
        </button>
        {bild && (
          <button className="knopf" onClick={() => setBild(null)}>
            Bild entfernen
          </button>
        )}
        <input ref={bildFeld} type="file" accept="image/*" hidden onChange={bildWaehlen} />
      </div>
      {bild && <img className="vorschau" src={`data:${bild.mime};base64,${bild.base64}`} alt="Ausgewähltes Bild" />}

      {fehler && <p className="umbruch meldung">Fehler: {fehler}</p>}
      {ergebnis && (
        <div className="antwort">
          <p className="leise klein">
            Antwort von {ergebnis.anbieter}
            {ergebnis.ausCache ? ' (aus dem Speicher, keine neue Anfrage)' : ''}
          </p>
          {ergebnis.hinweise.length > 0 && (
            <p className="leise klein umbruch">Übersprungen: {ergebnis.hinweise.join(' · ')}</p>
          )}
          <Markdown text={ergebnis.text} />
        </div>
      )}
    </div>
  )
}
