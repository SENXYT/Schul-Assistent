import { db } from './db'

// Sicherung: alle Daten als JSON-Datei herunterladen bzw. wieder einlesen.
// Wichtig: Einstellungen, deren Schlüssel mit "geheim_" beginnt (z. B. API-Schlüssel),
// kommen NIE in die Sicherung.

const GEHEIM = 'geheim_'

export async function exportieren(): Promise<void> {
  const daten = {
    app: 'schul-assistent',
    version: 1,
    exportiertAm: new Date().toISOString(),
    faecher: await db.faecher.toArray(),
    notizen: await db.notizen.toArray(),
    karten: await db.karten.toArray(),
    termine: await db.termine.toArray(),
    stunden: await db.stunden.toArray(),
    einstellungen: (await db.einstellungen.toArray()).filter((e) => !e.schluessel.startsWith(GEHEIM)),
  }

  const datei = new Blob([JSON.stringify(daten, null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(datei)
  link.download = `schul-assistent-sicherung-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export async function importieren(datei: File): Promise<string> {
  let daten: any
  try {
    daten = JSON.parse(await datei.text())
  } catch {
    throw new Error('Die Datei ist keine gültige Sicherung.')
  }
  if (daten?.app !== 'schul-assistent') {
    throw new Error('Diese Datei stammt nicht vom Schul-Assistenten.')
  }

  // Alles in einem Rutsch ersetzen: Entweder klappt alles oder es bleibt wie vorher.
  await db.transaction('rw', [db.faecher, db.notizen, db.karten, db.termine, db.stunden, db.einstellungen], async () => {
    await Promise.all([db.faecher.clear(), db.notizen.clear(), db.karten.clear(), db.termine.clear(), db.stunden.clear()])
    // Eigene geheime Einstellungen (Schlüssel) bleiben erhalten, der Rest wird ersetzt
    const alte = await db.einstellungen.toArray()
    await db.einstellungen.bulkDelete(alte.filter((e) => !e.schluessel.startsWith(GEHEIM)).map((e) => e.schluessel))

    await db.faecher.bulkAdd(daten.faecher ?? [])
    await db.notizen.bulkAdd(daten.notizen ?? [])
    await db.karten.bulkAdd(daten.karten ?? [])
    await db.termine.bulkAdd(daten.termine ?? [])
    await db.stunden.bulkAdd(daten.stunden ?? []) // ältere Sicherungen haben noch keinen Stundenplan
    await db.einstellungen.bulkPut((daten.einstellungen ?? []).filter((e: any) => !String(e.schluessel).startsWith(GEHEIM)))
  })

  const anzahl = (daten.faecher?.length ?? 0) + (daten.notizen?.length ?? 0) + (daten.karten?.length ?? 0) + (daten.termine?.length ?? 0) + (daten.stunden?.length ?? 0)
  return `${anzahl} Einträge wiederhergestellt.`
}
