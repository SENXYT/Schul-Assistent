import { NavLink, Outlet } from 'react-router-dom'

// Die Menüpunkte. Auf breiten Bildschirmen (Querformat) als Leiste links,
// auf schmalen (Hochformat, Split View) als Leiste unten.
const menue = [
  { pfad: '/', symbol: '🏠', name: 'Start' },
  { pfad: '/faecher', symbol: '📚', name: 'Fächer' },
  { pfad: '/notizen', symbol: '📝', name: 'Notizen' },
  { pfad: '/lernen', symbol: '🧠', name: 'Lernen' },
  { pfad: '/einstellungen', symbol: '⚙️', name: 'Einstellungen' },
]

export default function Layout() {
  return (
    <div className="rahmen">
      <nav className="navigation" aria-label="Hauptmenü">
        <div className="logo">Schul-Assistent</div>
        {menue.map((m) => (
          <NavLink key={m.pfad} to={m.pfad} end={m.pfad === '/'} className="nav-punkt">
            <span className="nav-symbol" aria-hidden="true">{m.symbol}</span>
            <span className="nav-name">{m.name}</span>
          </NavLink>
        ))}
      </nav>
      <main className="inhalt">
        <Outlet />
      </main>
    </div>
  )
}
