import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { istNativeApp } from '../lib/platform'
import { EINSTELLUNG_PLAN_UEBERNEHMEN, Untis, untisNeuesUebernehmen, type AbgleichErgebnis, type UntisSchule, type UntisStatus } from '../lib/untis'

// Anmeldung bei WebUntis und Einstellungen für den automatischen Abgleich (nur Android-App).

const INTERVALLE = [
  { minuten: 30, name: 'alle 30 Min.' },
  { minuten: 60, name: 'stündlich' },
  { minuten: 180, name: 'alle 3 Std.' },
]

function zeitText(ms: number): string {
  if (!ms) return 'noch nie'
  const d = new Date(ms)
  return d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function ergebnisText(e: AbgleichErgebnis | null): string {
  if (!e) return 'Abgleich fertig. Nichts Neues.'
  const teile = [`${e.stunden} Stunden im Plan`, `${e.neu} neue Einträge`]
  if (e.zusammengefuehrt) teile.push(`${e.zusammengefuehrt} mit vorhandenen Einträgen verknüpft`)
  return 'Abgleich fertig: ' + teile.join(', ') + '.'
}

export default function UntisEinstellungen() {
  const [status, setStatus] = useState<UntisStatus | null>(null)
  const [suche, setSuche] = useState('')
  const [schulen, setSchulen] = useState<UntisSchule[]>([])
  const [schule, setSchule] = useState<UntisSchule | null>(null)
  const [benutzer, setBenutzer] = useState('')
  const [passwort, setPasswort] = useState('')
  const [arbeitet, setArbeitet] = useState('')
  const [meldung, setMeldung] = useState('')
  const planUebernehmen = useLiveQuery(async () => (await db.einstellungen.get(EINSTELLUNG_PLAN_UEBERNEHMEN))?.wert !== false)
  const hinweise = useLiveQuery(async () => ((await db.einstellungen.get('untisHinweise'))?.wert as string[] | undefined) ?? [])

  const laden = () => Untis.status().then(setStatus).catch((f) => setMeldung('Fehler: ' + f.message))
  useEffect(() => {
    if (istNativeApp) laden()
  }, [])

  if (!istNativeApp) {
    return (
      <p className="leise">
        Der automatische Abgleich mit WebUntis (Stundenplan, Vertretungen, Hausaufgaben, Klausuren) geht nur in der Android-App:
        Der Browser darf WebUntis nicht direkt fragen (Sicherheitssperre), und im Hintergrund kann eine Web-App nichts abrufen.
        Im Browser kannst du den Stundenplan unter „Fächer“ als Kalenderdatei übernehmen.
      </p>
    )
  }

  // Ein Schritt mit Warte-Anzeige und Fehlermeldung
  async function tun(text: string, aufgabe: () => Promise<string | void>) {
    setArbeitet(text)
    setMeldung('')
    try {
      const ok = await aufgabe()
      if (ok) setMeldung(ok)
    } catch (f) {
      setMeldung('Fehler: ' + (f as Error).message)
    } finally {
      setArbeitet('')
      laden()
    }
  }

  const suchen = () =>
    tun('Suche Schulen …', async () => {
      const { schulen } = await Untis.schuleSuchen({ suche })
      setSchulen(schulen)
      if (schulen.length === 0) return 'Keine Schule gefunden. Anderen Suchbegriff probieren (z. B. nur den Ort).'
    })

  const anmelden = () =>
    tun('Anmelden und ersten Abgleich machen … (kann eine halbe Minute dauern)', async () => {
      if (!schule) throw new Error('Bitte zuerst die Schule auswählen.')
      await Untis.anmelden({ server: schule.server, schule: schule.schule, benutzer, passwort })
      setPasswort('')
      await Untis.benachrichtigungenErlauben().catch(() => undefined)
      return ergebnisText(await untisNeuesUebernehmen(true))
    })

  // Klappt das Abfragen nicht, den Fehler zeigen (statt ewig "Lädt …")
  if (!status) return meldung ? <p className="meldung">{meldung}</p> : <p className="leise">Lädt …</p>

  if (!status.angemeldet) {
    return (
      <div className="abschnitt">
        <p>
          Melde dich einmal mit deinem WebUntis-Konto an. Danach holt die App regelmäßig im Hintergrund deinen Stundenplan,
          Ausfälle und Vertretungen, Hausaufgaben und Klausuren und meldet Neues als Benachrichtigung.
        </p>
        <p className="leise klein">
          Dein Passwort bleibt auf diesem Gerät: verschlüsselt mit einem Schlüssel aus dem Android-Keystore. Es geht nur an
          WebUntis, nie an einen anderen Server, und ist nicht in der Sicherung (JSON-Export).
        </p>

        <label className="feld">
          <span>1. Schule suchen (Name oder Ort)</span>
          <div className="zeile">
            <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder="z. B. Lindlar" onKeyDown={(e) => e.key === 'Enter' && suchen()} />
            <button className="knopf" onClick={suchen} disabled={Boolean(arbeitet) || suche.trim().length < 3}>
              Suchen
            </button>
          </div>
        </label>
        {schulen.length > 0 && (
          <div className="fach-wahl">
            {schulen.slice(0, 12).map((s) => (
              <button
                key={s.server + s.schule}
                className={`fach-knopf ${schule?.schule === s.schule && schule.server === s.server ? 'gewaehlt' : ''}`}
                onClick={() => setSchule(s)}
              >
                {s.name}
                <span className="leise klein"> · {s.ort}</span>
              </button>
            ))}
          </div>
        )}

        {schule && (
          <>
            <p>
              Gewählt: <strong>{schule.name}</strong> <span className="leise klein">({schule.schule})</span>
            </p>
            <label className="feld">
              <span>2. Benutzername (wie bei WebUntis)</span>
              <input value={benutzer} onChange={(e) => setBenutzer(e.target.value)} autoCapitalize="off" autoCorrect="off" autoComplete="username" />
            </label>
            <label className="feld">
              <span>Passwort</span>
              <input type="password" value={passwort} onChange={(e) => setPasswort(e.target.value)} autoComplete="current-password" />
            </label>
            <div className="knopfgruppe">
              <button className="knopf haupt" onClick={anmelden} disabled={Boolean(arbeitet) || !benutzer.trim() || !passwort}>
                Anmelden
              </button>
            </div>
            <p className="leise klein">
              Meldest du dich bei WebUntis nur über „Mit Microsoft anmelden“ o. Ä. an (ohne eigenes WebUntis-Passwort), klappt das hier
              leider nicht. Dann bleibt der Weg über die Kalenderdatei unter „Fächer“.
            </p>
          </>
        )}

        {arbeitet && <p role="status">{arbeitet}</p>}
        {meldung && <p className="meldung">{meldung}</p>}
      </div>
    )
  }

  return (
    <div className="abschnitt">
      <p>
        Angemeldet als <strong>{status.benutzer}</strong> <span className="leise klein">({status.schule})</span>
      </p>
      <p className="klein">
        Letzter Abgleich: {zeitText(status.letzterSync)}
        {status.letzterFehler && <span className="warnung"> · Letzter Versuch fehlgeschlagen: {status.letzterFehler}</span>}
      </p>
      {hinweise && hinweise.length > 0 && (
        <ul className="klein leise">
          {hinweise.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      )}

      <div className="knopfgruppe">
        <button
          className="knopf haupt"
          disabled={Boolean(arbeitet)}
          onClick={() =>
            tun('Abgleich läuft …', async () => {
              await Untis.synchronisieren()
              return ergebnisText(await untisNeuesUebernehmen(true))
            })
          }
        >
          Jetzt abgleichen
        </button>
      </div>

      <div className="knopfgruppe" role="group" aria-label="Wie oft im Hintergrund abgleichen">
        <span className="klein" style={{ alignSelf: 'center' }}>Im Hintergrund:</span>
        {INTERVALLE.map((i) => (
          <button
            key={i.minuten}
            className={`knopf klein-knopf ${status.intervall === i.minuten ? 'aktiv' : ''}`}
            onClick={() => tun('', async () => Untis.setzeIntervall({ minuten: i.minuten }))}
          >
            {i.name}
          </button>
        ))}
      </div>
      <p className="leise klein">Android entscheidet selbst über den genauen Zeitpunkt (z. B. im Energiesparmodus später) und gleicht nur mit Internet ab.</p>

      <label className="zeile" style={{ gap: 10 }}>
        <input
          type="checkbox"
          className="haken"
          checked={planUebernehmen ?? true}
          onChange={(e) => db.einstellungen.put({ schluessel: EINSTELLUNG_PLAN_UEBERNEHMEN, wert: e.target.checked })}
        />
        <span>Wochen-Stundenplan automatisch aus WebUntis übernehmen (ersetzt den Plan unter „Fächer“)</span>
      </label>

      {!status.benachrichtigungen && (
        <div className="knopfgruppe">
          <button className="knopf" onClick={() => tun('', async () => ((await Untis.benachrichtigungenErlauben()).erlaubt ? 'Benachrichtigungen sind erlaubt.' : 'Abgelehnt. Erlauben geht auch in den Android-Einstellungen → Apps → Schul-Assistent → Benachrichtigungen.'))}>
            Benachrichtigungen erlauben
          </button>
          <span className="leise klein" style={{ alignSelf: 'center' }}>sonst gibt es keine Meldung bei Neuem</span>
        </div>
      )}

      <div className="knopfgruppe">
        <button
          className="knopf gefahr"
          onClick={() => confirm('Abmelden? Die gespeicherten Zugangsdaten werden gelöscht, der Abgleich hört auf. Eingetragene Termine bleiben.') && tun('', async () => {
            await Untis.abmelden()
            await db.planStunden.clear()
          })}
        >
          Abmelden
        </button>
      </div>
      {arbeitet && <p role="status">{arbeitet}</p>}
      {meldung && <p className="meldung">{meldung}</p>}
    </div>
  )
}
