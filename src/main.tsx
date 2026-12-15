import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { ladeThema, wendeThemaAn } from './lib/theme'
import { meinenPlanBeimStartEinfuegen } from './lib/meinPlan'
import { istNativeApp } from './lib/platform'
import { untisBeimStartAbholen } from './lib/untis'
import './styles.css'

// Dunkel-/Hellmodus sofort setzen, damit nichts aufblitzt
wendeThemaAn(ladeThema())

// Service Worker: sorgt dafür, dass die App offline startet und sich selbst aktualisiert.
// In der Android-App nicht nötig: Dort liegen alle Dateien schon in der App.
if (!istNativeApp) registerSW({ immediate: true })

// Persönlichen Stundenplan beim allerersten Start einfügen (nur einmal)
meinenPlanBeimStartEinfuegen()
  .catch((f) => console.error('Stundenplan:', f))
  // Android-App: Neues aus dem WebUntis-Abgleich übernehmen (erst danach, damit der eigene Plan zuerst da ist)
  .finally(() => untisBeimStartAbholen())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* HashRouter: Adressen wie .../#/faecher – funktioniert zuverlässig auf GitHub Pages */}
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
