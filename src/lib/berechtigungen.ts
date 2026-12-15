import { istAndroid, istInstalliert, istIOS } from './platform'

// Berechtigungen, die die App braucht – abfragen und selbst danach fragen.
// - Mikrofon: für die Spracheingabe
// - Dauerhafter Speicher: damit der Browser deine Daten nicht von selbst löscht, wenn der Platz knapp wird
// - Zwischenablage: um einen kopierten Screenshot einzufügen (nur Chrome fragt danach)

export type Stand = 'erlaubt' | 'abgelehnt' | 'offen' | 'unbekannt' | 'geht-nicht'

// Fragt den Browser, wie es gerade aussieht (ohne ein Fenster zu öffnen)
async function abfragen(name: string): Promise<Stand> {
  try {
    const p = await navigator.permissions.query({ name: name as PermissionName })
    return p.state === 'granted' ? 'erlaubt' : p.state === 'denied' ? 'abgelehnt' : 'offen'
  } catch {
    return 'unbekannt' // Browser kennt diese Abfrage nicht (z. B. ältere Safari-Versionen)
  }
}

export async function mikrofonStand(): Promise<Stand> {
  if (!navigator.mediaDevices?.getUserMedia) return 'geht-nicht'
  return abfragen('microphone')
}

// Öffnet das Frage-Fenster des Browsers. Das Mikrofon wird dabei sofort wieder ausgeschaltet –
// es wird nichts aufgenommen.
export async function mikrofonErlauben(): Promise<Stand> {
  try {
    const strom = await navigator.mediaDevices.getUserMedia({ audio: true })
    strom.getTracks().forEach((t) => t.stop())
    return 'erlaubt'
  } catch (f) {
    const name = (f as Error).name
    if (name === 'NotFoundError') return 'geht-nicht'
    return 'abgelehnt'
  }
}

export async function speicherStand(): Promise<Stand> {
  if (!navigator.storage?.persisted) return 'geht-nicht'
  return (await navigator.storage.persisted()) ? 'erlaubt' : 'offen'
}

export async function speicherErlauben(): Promise<Stand> {
  if (!navigator.storage?.persist) return 'geht-nicht'
  // Chrome entscheidet selbst (oft erst, wenn die App installiert ist oder oft benutzt wird)
  return (await navigator.storage.persist()) ? 'erlaubt' : 'offen'
}

// Zwischenablage: nur Chrome/Android kennt dafür eine Berechtigung. Safari fragt bei jedem Einfügen kurz nach.
export async function ablageStand(): Promise<Stand> {
  if (!navigator.clipboard?.read || istIOS) return 'geht-nicht'
  return abfragen('clipboard-read')
}

export async function ablageErlauben(): Promise<Stand> {
  try {
    await navigator.clipboard.read() // löst die Frage aus; der Inhalt wird nicht benutzt
    return 'erlaubt'
  } catch (f) {
    return (f as Error).name === 'NotAllowedError' ? await ablageStand() : 'erlaubt'
  }
}

// Erklärung, wie man eine abgelehnte Berechtigung wieder einschaltet (je nach Gerät)
export function wiederErlaubenHilfe(was = 'Mikrofon'): string {
  if (istIOS) {
    return `So geht es wieder: In Safari links in der Adressleiste auf „aA“ tippen → Website-Einstellungen → ${was} → Erlauben. Oder in der Einstellungen-App → Apps → Safari → ${was}.`
  }
  if (istAndroid && istInstalliert) {
    return `So geht es wieder: In Chrome die Seite öffnen → Schloss-Symbol links neben der Adresse → Berechtigungen → ${was} → Zulassen. Oder: Chrome → Einstellungen → Website-Einstellungen → ${was}.`
  }
  return `So geht es wieder: Auf das Schloss-Symbol links neben der Adresse tippen → Berechtigungen → ${was} → Zulassen. Danach die Seite neu laden.`
}
