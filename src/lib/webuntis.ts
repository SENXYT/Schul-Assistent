import type { Zeit } from './stundenplan'

// Stundenplan aus WebUntis übernehmen – über die Kalender-Datei (.ics), die WebUntis exportiert.
// Warum keine direkte Anmeldung? Der Browser darf WebUntis nicht direkt fragen (CORS-Sperre).
// Die Datei funktioniert dagegen überall (iPad, Android, offline) und dein Passwort bleibt bei dir.

// Ein Termin aus der Datei, schon aufbereitet
export interface UntisTermin {
  titel: string // z. B. "M" oder "Mathematik"
  raum: string
  tag: number // 1 = Montag … 5 = Freitag
  beginn: string // "07:55"
  ende: string // "08:40"
}

// Ergebnis: Uhrzeiten-Raster + wöchentlicher Plan (welcher Titel in welcher Stunde)
export interface UntisPlan {
  raster: Zeit[]
  stunden: { tag: number; stunde: number; titel: string; raum: string }[]
  titel: string[] // alle gefundenen Fächer-Titel, sortiert
}

// Sonderzeichen aus dem Kalender-Format zurückverwandeln ("\," → ",")
function entschluesseln(text: string): string {
  return text.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim()
}

// "20261214T075500" oder "20261214T065500Z" → Datum (Z = Weltzeit, sonst Ortszeit)
function leseDatum(wert: string): Date | null {
  const m = wert.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z?)$/)
  if (!m) return null // nur Datum ohne Uhrzeit (ganztägig) → nicht brauchbar
  const [, j, mo, t, h, mi, s, z] = m
  if (z) return new Date(Date.UTC(+j, +mo - 1, +t, +h, +mi, +(s ?? 0)))
  return new Date(+j, +mo - 1, +t, +h, +mi, +(s ?? 0))
}

const uhrzeit = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const minuten = (z: string) => +z.slice(0, 2) * 60 + +z.slice(3, 5)

// Liest die .ics-Datei und gibt alle Unterrichtsstunden zurück (ausgefallene werden übersprungen)
export function leseIcs(text: string): UntisTermin[] {
  // Lange Zeilen sind im Kalender-Format umgebrochen: Folgezeilen beginnen mit Leerzeichen
  const zeilen = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n')
  const termine: UntisTermin[] = []
  let felder: Record<string, string> | null = null

  for (const zeile of zeilen) {
    if (zeile === 'BEGIN:VEVENT') felder = {}
    else if (zeile === 'END:VEVENT' && felder) {
      const start = leseDatum(felder.DTSTART ?? '')
      const ende = leseDatum(felder.DTEND ?? '')
      const ausgefallen = /CANCELLED/i.test(felder.STATUS ?? '')
      const titel = entschluesseln(felder.SUMMARY ?? '')
      if (start && ende && !ausgefallen && titel) {
        const tag = start.getDay()
        if (tag >= 1 && tag <= 5) {
          termine.push({ titel, raum: entschluesseln(felder.LOCATION ?? ''), tag, beginn: uhrzeit(start), ende: uhrzeit(ende) })
        }
      }
      felder = null
    } else if (felder) {
      // "DTSTART;TZID=Europe/Berlin:20261214T075500" → Name "DTSTART", Wert "20261214T075500"
      const doppelpunkt = zeile.indexOf(':')
      if (doppelpunkt > 0) felder[zeile.slice(0, doppelpunkt).split(';')[0].toUpperCase()] = zeile.slice(doppelpunkt + 1)
    }
  }
  return termine
}

// Macht aus den einzelnen Terminen einen Wochenplan
export function baueWochenplan(termine: UntisTermin[]): UntisPlan {
  // 1. Raster: alle vorkommenden Zeitspannen. Doppelstunden (die eine kürzere Stunde enthalten) fallen weg.
  const spannen = [...new Set(termine.map((t) => `${t.beginn}-${t.ende}`))].map((s) => {
    const [beginn, ende] = s.split('-')
    return { beginn, ende }
  })
  const enthaeltKuerzere = (a: Zeit) =>
    spannen.some((b) => b !== a && minuten(b.beginn) >= minuten(a.beginn) && minuten(b.ende) <= minuten(a.ende))
  const raster: Zeit[] = []
  for (const z of spannen.filter((z) => !enthaeltKuerzere(z)).sort((a, b) => minuten(a.beginn) - minuten(b.beginn))) {
    // Überschneidungen (z. B. verschobene Einzeltermine) auslassen
    const letzte = raster[raster.length - 1]
    if (!letzte || minuten(z.beginn) >= minuten(letzte.ende)) raster.push(z)
  }

  // 2. Für jedes Feld (Tag + Stunde) zählen, welcher Titel wie oft vorkommt → der häufigste gewinnt.
  //    So stören einzelne Vertretungen nicht, wenn die Datei mehrere Wochen enthält.
  const zaehler = new Map<string, Map<string, { anzahl: number; raum: string }>>()
  for (const t of termine) {
    raster.forEach((z, i) => {
      // Stunde liegt komplett im Termin? (Doppelstunden füllen so zwei Felder)
      if (minuten(z.beginn) >= minuten(t.beginn) && minuten(z.ende) <= minuten(t.ende)) {
        const feld = `${t.tag}-${i + 1}`
        if (!zaehler.has(feld)) zaehler.set(feld, new Map())
        const proTitel = zaehler.get(feld)!
        const alt = proTitel.get(t.titel)
        proTitel.set(t.titel, { anzahl: (alt?.anzahl ?? 0) + 1, raum: t.raum || alt?.raum || '' })
      }
    })
  }

  const stunden: UntisPlan['stunden'] = []
  for (const [feld, proTitel] of zaehler) {
    const [tag, stunde] = feld.split('-').map(Number)
    const [titel, { raum }] = [...proTitel].sort((a, b) => b[1].anzahl - a[1].anzahl)[0]
    stunden.push({ tag, stunde, titel, raum })
  }

  const titel = [...new Set(stunden.map((s) => s.titel))].sort((a, b) => a.localeCompare(b, 'de'))
  return { raster: raster.slice(0, 14), stunden: stunden.filter((s) => s.stunde <= 14), titel }
}
