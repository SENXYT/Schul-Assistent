import FaecherListe from '../components/FaecherListe'
import JetztKarte from '../components/JetztKarte'
import StundenplanTabelle from '../components/StundenplanTabelle'
import ZeitrasterEditor from '../components/ZeitrasterEditor'
import WebUntisImport from '../components/WebUntisImport'
import MeinPlanKarte from '../components/MeinPlanKarte'

// Seite "Fächer": Fächer verwalten, Stundenplan eintragen, Uhrzeiten einstellen
export default function Faecher() {
  return (
    <div className="seite">
      <h1>Fächer &amp; Stundenplan</h1>
      <JetztKarte />
      <WebUntisImport />
      <FaecherListe />
      <StundenplanTabelle />
      <ZeitrasterEditor />
      <MeinPlanKarte />
    </div>
  )
}
