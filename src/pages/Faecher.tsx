import FaecherListe from '../components/FaecherListe'
import JetztKarte from '../components/JetztKarte'
import StundenplanTabelle from '../components/StundenplanTabelle'
import ZeitrasterEditor from '../components/ZeitrasterEditor'

// Seite "Fächer": Fächer verwalten, Stundenplan eintragen, Uhrzeiten einstellen
export default function Faecher() {
  return (
    <div className="seite">
      <h1>📚 Fächer & Stundenplan</h1>
      <JetztKarte />
      <FaecherListe />
      <StundenplanTabelle />
      <ZeitrasterEditor />
    </div>
  )
}
