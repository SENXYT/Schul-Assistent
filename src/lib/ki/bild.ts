import type { Bild } from './anbieter'

// Verkleinert ein Foto/Screenshot, bevor es an die KI geht.
// Kleinere Bilder = schneller, weniger Datenvolumen und die Limits halten länger.
export async function verkleinereBild(datei: Blob, maxSeite = 1280, qualitaet = 0.8): Promise<Bild> {
  const adresse = URL.createObjectURL(datei)
  try {
    const img = await new Promise<HTMLImageElement>((ok, fehler) => {
      const i = new Image()
      i.onload = () => ok(i)
      i.onerror = () => fehler(new Error('Das Bild konnte nicht geladen werden.'))
      i.src = adresse
    })

    // Seitenverhältnis behalten, längste Seite höchstens maxSeite Pixel
    const faktor = Math.min(1, maxSeite / Math.max(img.naturalWidth, img.naturalHeight))
    const breite = Math.round(img.naturalWidth * faktor)
    const hoehe = Math.round(img.naturalHeight * faktor)

    const leinwand = document.createElement('canvas')
    leinwand.width = breite
    leinwand.height = hoehe
    const ctx = leinwand.getContext('2d')
    if (!ctx) throw new Error('Bild-Verkleinerung nicht möglich.')
    ctx.fillStyle = '#ffffff' // durchsichtige Stellen (PNG) weiß machen
    ctx.fillRect(0, 0, breite, hoehe)
    ctx.drawImage(img, 0, 0, breite, hoehe)

    const dataUrl = leinwand.toDataURL('image/jpeg', qualitaet)
    return { mime: 'image/jpeg', base64: dataUrl.split(',')[1] }
  } finally {
    URL.revokeObjectURL(adresse)
  }
}
