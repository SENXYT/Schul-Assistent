// Dunkelmodus: "system" folgt der Geräteeinstellung, sonst fest hell oder dunkel.
export type Thema = 'system' | 'hell' | 'dunkel'

const SPEICHER = 'thema'

export function ladeThema(): Thema {
  try {
    const t = localStorage.getItem(SPEICHER)
    if (t === 'hell' || t === 'dunkel' || t === 'system') return t
  } catch {
    // Speicher nicht verfügbar (z. B. privater Modus) – dann einfach Standard
  }
  return 'system'
}

export function setzeThema(thema: Thema): void {
  try {
    localStorage.setItem(SPEICHER, thema)
  } catch {
    // ignorieren
  }
  wendeThemaAn(thema)
}

export function wendeThemaAn(thema: Thema): void {
  const dunkel =
    thema === 'dunkel' || (thema === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.thema = dunkel ? 'dunkel' : 'hell'
}

// Wenn das Gerät zwischen hell/dunkel wechselt und "system" gewählt ist, mitwechseln
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (ladeThema() === 'system') wendeThemaAn('system')
})
