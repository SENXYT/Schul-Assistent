// Erkennt, auf welchem Gerät die App läuft. Damit blenden wir später Funktionen aus,
// die es auf einer Plattform nicht gibt (z. B. Live-Bildschirm nur in der Android-App).

const ua = navigator.userAgent

// iPadOS meldet sich oft als "Mac", hat aber einen Touchscreen
export const istIOS =
  /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const istAndroid = /Android/i.test(ua)

// Läuft als installierte App vom Homescreen (nicht im normalen Browser-Tab)?
export const istInstalliert =
  window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true

// Läuft in der Android-App (Capacitor) – kommt erst ab Schritt 9 dazu
export const istNativeApp = Boolean((window as any).Capacitor?.isNativePlatform?.())

export function plattformName(): string {
  if (istNativeApp) return 'Android-App'
  if (istIOS) return istInstalliert ? 'iPad (Homescreen-App)' : 'iPad (Safari)'
  if (istAndroid) return istInstalliert ? 'Android (Homescreen-App)' : 'Android (Browser)'
  return 'Computer (Browser)'
}
