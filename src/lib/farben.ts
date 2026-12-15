// Farben für die Fächer: kräftig genug für hell und dunkel
export const FACH_FARBEN = [
  '#4f46e5', // Indigo
  '#2563eb', // Blau
  '#0891b2', // Türkis
  '#059669', // Grün
  '#65a30d', // Hellgrün
  '#ca8a04', // Senf
  '#ea580c', // Orange
  '#dc2626', // Rot
  '#db2777', // Pink
  '#9333ea', // Lila
  '#78716c', // Grau-Braun
  '#475569', // Schiefer
]

// Schwarzer oder weißer Text – je nachdem, was auf der Farbe besser lesbar ist
export function textFarbe(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const helligkeit = (r * 299 + g * 587 + b * 114) / 1000
  return helligkeit > 150 ? '#111827' : '#ffffff'
}
