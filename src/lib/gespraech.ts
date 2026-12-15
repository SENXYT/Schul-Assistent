import type { Fach } from '../db/db'
import type { Bild } from './ki/anbieter'

// Das aktuelle Gespräch mit der KI (Seite "Fragen").
// Es wird nur für diese Sitzung im Browser gemerkt (sessionStorage), damit es nicht verloren geht,
// wenn man kurz eine andere Seite oder App öffnet. Dauerhaft speichern geht über "Als Mitschrift speichern".

export interface GespraechNachricht {
  rolle: 'user' | 'assistant'
  text: string
  anbieter?: string // wer geantwortet hat
  ausCache?: boolean
}

export interface Gespraech {
  // undefined = noch nicht gewählt (dann wird das Fach nach Stundenplan vorgeschlagen), null = ohne Fach
  fachId?: number | null
  tutor: boolean // Tutor-Modus: Hinweise statt fertiger Lösung
  bild?: Bild // Screenshot/Foto zur Frage (schon verkleinert)
  nachrichten: GespraechNachricht[]
}

const SPEICHER = 'schul-assistent-gespraech'

export function ladeGespraech(): Gespraech {
  try {
    const roh = sessionStorage.getItem(SPEICHER)
    if (roh) {
      const g = JSON.parse(roh) as Gespraech
      if (Array.isArray(g.nachrichten)) return g
    }
  } catch {
    // kaputt oder nicht erlaubt → neu anfangen
  }
  return { tutor: false, nachrichten: [] }
}

export function speichereGespraech(g: Gespraech): void {
  try {
    sessionStorage.setItem(SPEICHER, JSON.stringify(g))
  } catch {
    // Speicher voll (sehr großes Bild) → dann eben nur im Arbeitsspeicher
  }
}

// Neues Gespräch beginnen (Tutor-Einstellung vom letzten Mal behalten)
export function neuesGespraech(bild?: Bild): Gespraech {
  const g: Gespraech = { tutor: ladeGespraech().tutor, bild, nachrichten: [] }
  speichereGespraech(g)
  return g
}

// ---------- Bild aus der Zwischenablage ----------

// Gibt es den Knopf "Bild aus Zwischenablage"? (Safari und Chrome können das, ältere Browser nicht)
export const zwischenablageLesbar = typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.read)

export async function bildAusZwischenablage(): Promise<Blob> {
  let eintraege: ClipboardItems
  try {
    eintraege = await navigator.clipboard.read()
  } catch {
    throw new Error('Kein Zugriff auf die Zwischenablage. Bitte erlauben oder das Bild über „Screenshot oder Foto wählen“ nehmen.')
  }
  for (const eintrag of eintraege) {
    const typ = eintrag.types.find((t) => t.startsWith('image/'))
    if (typ) return eintrag.getType(typ)
  }
  throw new Error('In der Zwischenablage ist kein Bild. Erst einen Screenshot machen und „Kopieren“ wählen.')
}

// ---------- Anweisung an die KI ----------

export function systemAnweisung(fach: Fach | undefined, tutor: boolean, mitBild: boolean): string {
  const teile = [
    'Du bist ein geduldiger Lernassistent für einen Schüler der gymnasialen Oberstufe in NRW (Zentralabitur).',
    fach ? `Fach: ${fach.name} (${fach.kurs === 'LK' ? 'Leistungskurs' : 'Grundkurs'}).` : '',
    'Antworte immer auf Deutsch, in einfacher, klarer Sprache. Schreibe Formeln in LaTeX: $…$ im Text, $$…$$ in einer eigenen Zeile.',
    'Nutze Markdown sparsam (kurze Absätze, Listen). Keine Emojis.',
    'Enthält eine Aufgabe Operatoren (z. B. nennen, erläutern, beurteilen, berechnen), richte dich nach ihrer Bedeutung im NRW-Abitur.',
    mitBild
      ? 'Zur Frage gehört ein Bild, meist ein Screenshot einer Aufgabe, eines Arbeitsblatts oder eines Tafelbilds. Lies es genau. Ist etwas unleserlich, sag das ehrlich.'
      : '',
    tutor
      ? 'Du arbeitest im TUTOR-MODUS: Verrate die Lösung NICHT. Führe den Schüler mit Leitfragen und kleinen Hinweisen selbst zur Lösung – ' +
        'immer nur einen Schritt pro Antwort, dann wartest du auf seine Antwort. Prüfe seine Antworten: Ist etwas richtig, sag es kurz und gehe zum nächsten Schritt. ' +
        'Ist etwas falsch, zeige, wo der Fehler steckt, ohne ihn selbst zu verbessern. ' +
        'Nur wenn der Schüler ausdrücklich um die Lösung bittet (z. B. „Lösung zeigen“), gibst du die vollständige Lösung mit Erklärung. ' +
        'Halte dich kurz (höchstens etwa 6 Sätze).'
      : 'Erkläre Schritt für Schritt und nenne am Ende kurz das Ergebnis. Ist die Frage kurz, antworte auch kurz.',
  ]
  return teile.filter(Boolean).join('\n')
}

// Text für "Als Mitschrift speichern"
export function gespraechAlsText(g: Gespraech): string {
  const zeilen: string[] = []
  if (g.bild) zeilen.push('*(Zur Frage gehörte ein Bild – es wird nicht mitgespeichert.)*', '')
  for (const n of g.nachrichten) {
    zeilen.push(n.rolle === 'user' ? '**Frage:**' : '**Antwort:**', '', n.text.trim(), '')
  }
  return zeilen.join('\n').trim()
}
