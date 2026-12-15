import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Start from './pages/Start'
import Faecher from './pages/Faecher'
import Notizen from './pages/Notizen'
import Mitschrift from './pages/Mitschrift'
import Lernen from './pages/Lernen'
import Fragen from './pages/Fragen'
import Einstellungen from './pages/Einstellungen'

// Hier steht, welche Adresse welche Seite zeigt
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Start />} />
        <Route path="faecher" element={<Faecher />} />
        <Route path="notizen" element={<Notizen />} />
        <Route path="notizen/:id" element={<Mitschrift />} />
        <Route path="fragen" element={<Fragen />} />
        <Route path="lernen" element={<Lernen />} />
        <Route path="einstellungen" element={<Einstellungen />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
