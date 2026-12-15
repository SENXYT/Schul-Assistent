import { frageKI, kuerzeText } from './ki/router'
import { datumSchoen, notizTitel } from './notizen'
import type { Notiz } from '../db/db'

// Zusammenfassungen von Mitschriften mit der KI.

const SYSTEM =
  'Du hilfst einer Schülerin oder einem Schüler der gymnasialen Oberstufe in NRW beim Lernen. ' +
  'Antworte auf Deutsch in Markdown. Nutze kurze Stichpunkte und Zwischenüberschriften (###), ' +
  'wichtige Fachbegriffe **fett**, Formeln in LaTeX mit $…$. Keine Emojis. ' +
  'Halte dich an den Inhalt der Mitschrift und erfinde nichts dazu. ' +
  'Wenn etwas offensichtlich falsch ist, weise am Ende kurz unter "Zum Prüfen" darauf hin.'

// Eine einzelne Mitschrift zusammenfassen
export async function fasseNotizZusammen(notiz: Notiz, fachName: string): Promise<string> {
  const ergebnis = await frageKI({
    system: SYSTEM,
    nachrichten: [
      {
        rolle: 'user',
        text:
          `Fasse diese Mitschrift aus dem Fach ${fachName} zusammen (höchstens etwa 200 Wörter). ` +
          `Am Ende: 2–3 Fragen zur Selbstkontrolle.\n\n` +
          `Titel: ${notizTitel(notiz)}\nDatum: ${datumSchoen(notiz.datum)}\n\n${notiz.text}`,
      },
    ],
  })
  return ergebnis.text
}

// Mehrere Mitschriften eines Fachs zu einem Lernzettel zusammenfassen
export async function fasseFachZusammen(notizen: Notiz[], fachName: string): Promise<string> {
  // Älteste zuerst, damit die KI den Verlauf des Unterrichts sieht. Jede einzeln begrenzen.
  const teile = [...notizen]
    .sort((a, b) => a.datum.localeCompare(b.datum))
    .map((n) => `## ${notizTitel(n)} (${datumSchoen(n.datum)})\n${kuerzeText(n.text, 2500)}`)
  const ergebnis = await frageKI({
    system: SYSTEM,
    nachrichten: [
      {
        rolle: 'user',
        text:
          `Erstelle aus diesen ${notizen.length} Mitschriften im Fach ${fachName} einen Lernzettel ` +
          `(höchstens etwa 400 Wörter): die wichtigsten Themen, Begriffe und Zusammenhänge. ` +
          `Am Ende: 3–5 Fragen zur Selbstkontrolle.\n\n${teile.join('\n\n')}`,
      },
    ],
  })
  return ergebnis.text
}
