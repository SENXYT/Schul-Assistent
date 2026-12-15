import type { CapacitorConfig } from '@capacitor/cli'

// Einstellungen für die Android-App (Capacitor).
// Die App zeigt dieselbe Web-App an, nur eingebaut in eine echte Android-App mit Extras.
const config: CapacitorConfig = {
  appId: 'de.schulassistent.app',
  appName: 'Schul-Assistent',
  webDir: 'dist',
  android: {
    // Hintergrundfarbe beim Start (Papier), damit nichts weiß aufblitzt
    backgroundColor: '#f3ecdf',
  },
  plugins: {
    // Anfragen an KI-Anbieter laufen in der App über natives HTTP → keine CORS-Probleme
    CapacitorHttp: { enabled: false },
  },
}

export default config
