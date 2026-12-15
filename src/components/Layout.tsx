import { NavLink, Outlet } from 'react-router-dom'
import SchnellKnopf from './SchnellKnopf'
import TeilenEmpfang from './TeilenEmpfang'

// Die Menüpunkte. Auf breiten Bildschirmen (Querformat) als Leiste links,
// auf schmalen (Hochformat, Split View) als Leiste unten.
// "kurz" = Name in der schmalen Leiste unten (dort ist wenig Platz)
const menue = [
  { pfad: '/', name: 'Start' },
  { pfad: '/faecher', name: 'Fächer' },
  { pfad: '/notizen', name: 'Notizen' },
  { pfad: '/termine', name: 'Termine' },
  { pfad: '/klausuren', name: 'Klausuren', kurz: 'Klausur' },
  { pfad: '/fragen', name: 'Fragen' },
  { pfad: '/lernen', name: 'Lernen' },
  { pfad: '/suche', name: 'Suche' },
  { pfad: '/einstellungen', name: 'Einstellungen', kurz: 'Optionen' },
]

export default function Layout() {
  return (
    <div className="rahmen">
      <nav className="navigation" aria-label="Hauptmenü">
        <div className="logo">Schul-Assistent</div>
        {menue.map((m) => (
          <NavLink key={m.pfad} to={m.pfad} end={m.pfad === '/'} className="nav-punkt">
            <span className="nav-name">{m.name}</span>
            <span className="nav-kurz">{m.kurz ?? m.name}</span>
          </NavLink>
        ))}
      </nav>
      <main className="inhalt">
        <Outlet />
      </main>
      <SchnellKnopf />
      <TeilenEmpfang />
    </div>
  )
}
