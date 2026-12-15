import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { istNativeApp } from '../lib/platform'
import { Untis } from '../lib/untis'

// Startseite der Android-App: Solange WebUntis nicht verbunden ist, darauf hinweisen.

export default function UntisHinweis() {
  const [angemeldet, setAngemeldet] = useState<boolean | null>(null)
  useEffect(() => {
    if (!istNativeApp) return
    Untis.status()
      .then((s) => setAngemeldet(s.angemeldet))
      .catch(() => setAngemeldet(false))
  }, [])
  if (!istNativeApp || angemeldet !== false) return null

  return (
    <section className="karte">
      <h2>WebUntis verbinden</h2>
      <p>Einmal anmelden, dann holt die App Stundenplan, Vertretungen, Hausaufgaben und Klausuren automatisch.</p>
      <div className="knopfgruppe">
        <Link to="/einstellungen" className="knopf haupt link-knopf">
          Jetzt verbinden
        </Link>
      </div>
    </section>
  )
}
