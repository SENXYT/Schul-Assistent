import { NavLink, Outlet } from 'react-router-dom'
import SchnellKnopf from './SchnellKnopf'

// Die Menüpunkte. Auf breiten Bildschirmen (Querformat) als Leiste links,
// auf schmalen (Hochformat, Split View) als Leiste unten.
const menue = [
  { pfad: '/', name: 'Start' },
  { pfad: '/faecher', name: 'Fächer' },
  { pfad: '/notizen', name: 'Notizen' },
  { pfad: '/fragen', name: 'Fragen' },
  { pfad: '/lernen', name: 'Lernen' },
  { pfad: '/einstellungen', name: 'Einstellungen' },
]

export default function Layout() {
  return (
    <div className="rahmen">
      <nav className="navigation" aria-label="Hauptmenü">
        <div className="logo">Schul-Assistent</div>
        {menue.map((m) => (
          <NavLink key={m.pfad} to={m.pfad} end={m.pfad === '/'} className="nav-punkt">
            <span className="nav-name">{m.name}</span>
          </NavLink>
        ))}
      </nav>
      <main className="inhalt">
        <Outlet />
      </main>
      <SchnellKnopf />
    </div>
  )
}
