import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { ladeThema, wendeThemaAn } from './lib/theme'
import { meinenPlanBeimStartEinfuegen } from './lib/meinPlan'
import './styles.css'

// Dunkel-/Hellmodus sofort setzen, damit nichts aufblitzt
wendeThemaAn(ladeThema())

// Service Worker: sorgt dafür, dass die App offline startet und sich selbst aktualisiert
registerSW({ immediate: true })

// Persönlichen Stundenplan beim allerersten Start einfügen (nur einmal)
meinenPlanBeimStartEinfuegen().catch((f) => console.error('Stundenplan:', f))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* HashRouter: Adressen wie .../#/faecher – funktioniert zuverlässig auf GitHub Pages */}
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
