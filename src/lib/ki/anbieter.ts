// Die KI-Anbieter und wie man mit ihnen spricht.
// Groq, Mistral und OpenRouter sprechen alle das gleiche "OpenAI-Format",
// nur Gemini (Google) hat ein eigenes Format.

export type AnbieterId = 'gemini' | 'groq' | 'mistral' | 'openrouter'

export interface AnbieterInfo {
  id: AnbieterId
  name: string
  schluesselLink: string // wo man kostenlos einen API-Schlüssel bekommt
  hinweis: string // kurzer Tipp zum kostenlosen Schlüssel
  standardModell: string // für Text
  standardBildModell: string // für Fragen mit Bild ("" = kann keine Bilder)
}

export const ANBIETER: AnbieterInfo[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    schluesselLink: 'https://aistudio.google.com/apikey',
    hinweis: 'Mit Google-Konto anmelden, "Create API key" tippen. Kann Bilder.',
    standardModell: 'gemini-2.5-flash',
    standardBildModell: 'gemini-2.5-flash',
  },
  {
    id: 'groq',
    name: 'Groq',
    schluesselLink: 'https://console.groq.com/keys',
    hinweis: 'Sehr schnell. Konto anlegen, "Create API Key" tippen.',
    standardModell: 'llama-3.3-70b-versatile',
    standardBildModell: 'meta-llama/llama-4-scout-17b-16e-instruct',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    schluesselLink: 'https://console.mistral.ai/api-keys',
    hinweis:
      'Beim Anmelden den kostenlosen Tarif "Experiment" wählen (Handynummer nötig, keine Kreditkarte). ' +
      'Achtung: Mistral darf Anfragen aus dem Gratis-Tarif zum Training nutzen.',
    standardModell: 'mistral-small-latest',
    standardBildModell: 'mistral-small-latest',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    schluesselLink: 'https://openrouter.ai/keys',
    hinweis: 'Viele Gratis-Modelle (enden auf ":free"). Die App sucht sich selbst ein passendes aus.',
    standardModell: 'google/gemma-4-31b-it:free',
    standardBildModell: 'google/gemma-4-31b-it:free',
  },
]

// Eine Nachricht im Gespräch
export interface Nachricht {
  rolle: 'user' | 'assistant'
  text: string
}

// Ein Bild, schon verkleinert und als Base64-Text
export interface Bild {
  mime: string // z. B. "image/jpeg"
  base64: string // ohne "data:...;base64,"-Anfang
}

export interface Anfrage {
  system?: string // Anweisung an die KI, wie sie sich verhalten soll
  nachrichten: Nachricht[] // die letzte ist die aktuelle Frage
  bild?: Bild // gehört zur letzten Nachricht
}

// Fehler mit HTTP-Status, damit der Router weiß, was los war
export class KiFehler extends Error {
  status: number
  constructor(meldung: string, status = 0) {
    super(meldung)
    this.status = status
  }
}

const OPENAI_ADRESSEN: Record<Exclude<AnbieterId, 'gemini'>, string> = {
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
}

// Schickt eine Anfrage an genau einen Anbieter und gibt den Antwort-Text zurück
export async function sendeAn(
  id: AnbieterId,
  schluessel: string,
  modell: string,
  anfrage: Anfrage,
  signal: AbortSignal,
): Promise<string> {
  if (id === 'gemini') return sendeAnGemini(schluessel, modell, anfrage, signal)
  return sendeOpenAIFormat(OPENAI_ADRESSEN[id], schluessel, modell, anfrage, signal)
}

async function sendeOpenAIFormat(
  adresse: string,
  schluessel: string,
  modell: string,
  anfrage: Anfrage,
  signal: AbortSignal,
): Promise<string> {
  const messages: any[] = []
  if (anfrage.system) messages.push({ role: 'system', content: anfrage.system })
  anfrage.nachrichten.forEach((n, i) => {
    const istLetzte = i === anfrage.nachrichten.length - 1
    if (istLetzte && anfrage.bild) {
      // Bild + Text zusammen in einer Nachricht
      messages.push({
        role: n.rolle,
        content: [
          { type: 'text', text: n.text },
          { type: 'image_url', image_url: { url: `data:${anfrage.bild.mime};base64,${anfrage.bild.base64}` } },
        ],
      })
    } else {
      messages.push({ role: n.rolle, content: n.text })
    }
  })

  const antwort = await fetch(adresse, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${schluessel}`,
    },
    body: JSON.stringify({ model: modell, messages, max_tokens: 2048 }),
  })
  const daten = await leseJson(antwort)
  const text = daten?.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw new KiFehler('Leere Antwort erhalten.')
  return text
}

async function sendeAnGemini(schluessel: string, modell: string, anfrage: Anfrage, signal: AbortSignal): Promise<string> {
  const contents = anfrage.nachrichten.map((n, i) => {
    const parts: any[] = [{ text: n.text }]
    if (i === anfrage.nachrichten.length - 1 && anfrage.bild) {
      parts.push({ inline_data: { mime_type: anfrage.bild.mime, data: anfrage.bild.base64 } })
    }
    return { role: n.rolle === 'assistant' ? 'model' : 'user', parts }
  })
  const body: any = { contents, generationConfig: { maxOutputTokens: 2048 } }
  if (anfrage.system) body.systemInstruction = { parts: [{ text: anfrage.system }] }

  const adresse = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modell)}:generateContent`
  const antwort = await fetch(adresse, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': schluessel },
    body: JSON.stringify(body),
  })
  const daten = await leseJson(antwort)
  const teile: any[] = daten?.candidates?.[0]?.content?.parts ?? []
  const text = teile.map((t) => t.text ?? '').join('')
  if (!text.trim()) throw new KiFehler('Leere Antwort erhalten (evtl. vom Sicherheitsfilter blockiert).')
  return text
}

// Liest die Antwort; bei Fehler-Status eine verständliche Meldung
async function leseJson(antwort: Response): Promise<any> {
  let daten: any = null
  try {
    daten = await antwort.json()
  } catch {
    // keine JSON-Antwort
  }
  if (!antwort.ok) {
    const s = antwort.status
    const grund =
      s === 401 || s === 403
        ? 'Schlüssel ungültig oder ohne Berechtigung'
        : s === 429
          ? 'Limit erreicht (zu viele Anfragen)'
          : s === 404
            ? 'Modell nicht gefunden'
            : s >= 500
              ? 'Server-Problem beim Anbieter'
              : 'Anfrage abgelehnt'
    const detail = daten?.error?.message ?? daten?.message ?? ''
    throw new KiFehler(`${grund} (${s})${detail ? ': ' + String(detail).slice(0, 150) : ''}`, s)
  }
  return daten
}

// ---------- Schlüssel erkennen und Modelle automatisch wählen ----------

// Am Anfang des Schlüssels sieht man meistens, von welchem Anbieter er ist.
// Mistral-Schlüssel haben keinen festen Anfang (nur 32 Buchstaben/Ziffern).
export function erkenneAnbieter(schluessel: string): AnbieterId | null {
  const s = schluessel.trim()
  if (s.startsWith('AIza')) return 'gemini'
  if (s.startsWith('gsk_')) return 'groq'
  if (s.startsWith('sk-or-')) return 'openrouter'
  if (/^[A-Za-z0-9]{32}$/.test(s)) return 'mistral'
  return null
}

// Ein Modell, das der Anbieter gerade anbietet
export interface ModellInfo {
  id: string
  bild: boolean // versteht Bilder?
  kostenlos: boolean // im Gratis-Tarif nutzbar?
}

// Welche Modelle sind kostenlos? (Stand Dezember 2026, vorsichtig geschätzt)
// - Gemini: nur "Flash"/"Flash-Lite" und Gemma haben einen Gratis-Tarif, "Pro" usw. kosten Geld.
// - Groq: Im Gratis-Tarif sind alle Modelle nutzbar (nur mit Limit).
// - Mistral: Gratis-Tarif "Experiment" – die großen Spitzenmodelle (Large/Medium) sind evtl. nicht dabei.
// - OpenRouter: nur Modelle mit ":free" am Ende bzw. Preis 0.
function geminiKostenlos(id: string): boolean {
  return /flash|gemma/.test(id) && !/pro/.test(id)
}

// Fragt beim Anbieter nach, welche Modelle es mit diesem Schlüssel gibt.
// Klappt das, ist der Schlüssel gleichzeitig als gültig bestätigt.
export async function ladeModellListe(id: AnbieterId, schluessel: string, signal?: AbortSignal): Promise<ModellInfo[]> {
  if (id === 'gemini') {
    const antwort = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      signal,
      headers: { 'x-goog-api-key': schluessel },
    })
    const daten = await leseJson(antwort)
    return (daten?.models ?? [])
      .filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      // Modelle, die nur Bilder/Ton erzeugen oder Spezialaufgaben haben, sind für uns nutzlos
      .filter((m: any) => !/tts|image|audio|live|embedding|aqa|robotics|computer-use|veo|imagen|learnlm/i.test(m.name))
      .map((m: any) => {
        const mid = String(m.name).replace(/^models\//, '')
        return { id: mid, bild: true, kostenlos: geminiKostenlos(mid) }
      })
  }
  const adresse = {
    groq: 'https://api.groq.com/openai/v1/models',
    mistral: 'https://api.mistral.ai/v1/models',
    openrouter: 'https://openrouter.ai/api/v1/models',
  }[id]
  const antwort = await fetch(adresse, { signal, headers: { Authorization: `Bearer ${schluessel}` } })
  const daten = await leseJson(antwort)
  const liste: any[] = daten?.data ?? []
  if (id === 'mistral') {
    return liste
      .filter((m) => m.capabilities?.completion_chat !== false)
      .map((m) => ({ id: m.id, bild: Boolean(m.capabilities?.vision), kostenlos: !/large|medium/.test(m.id) }))
  }
  if (id === 'openrouter') {
    // Kostenlos = ":free" am Ende oder Preis 0 (sonst wird Guthaben verbraucht)
    return liste
      .filter((m) => !String(m.id).startsWith('~') && !/^openrouter\//.test(m.id))
      .map((m) => ({
        id: m.id,
        bild: (m.architecture?.input_modalities ?? []).includes('image'),
        kostenlos: String(m.id).endsWith(':free') || (Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0),
      }))
  }
  // Groq: verrät keine Fähigkeiten, also am Namen erkennen
  return liste
    .filter((m) => !/whisper|tts|guard|playai|orpheus|compound|allam/i.test(m.id))
    .map((m) => ({ id: m.id, bild: /llama-4|vision/i.test(m.id), kostenlos: true }))
}

// Wunschliste pro Anbieter: das erste Modell, das es gibt, wird genommen.
const VORLIEBEN: Record<AnbieterId, RegExp[]> = {
  gemini: [], // wird unten nach Versionsnummer gewählt
  groq: [/^llama-3\.3-70b/, /gpt-oss-120b/, /qwen3?-32b/, /kimi/, /llama-4-maverick/, /llama-4-scout/, /llama/],
  mistral: [/^mistral-small-latest$/, /^mistral-medium-latest$/, /^mistral-large-latest$/, /small/, /medium/],
  openrouter: [/gemma-4-31b/, /gemma/, /glm/, /nemotron-3-ultra/, /llama-3\.3-70b/, /deepseek/, /qwen/, /llama/, /mistral/],
}

function nachVorliebe(modelle: ModellInfo[], vorlieben: RegExp[]): string {
  for (const muster of vorlieben) {
    const treffer = modelle.find((m) => muster.test(m.id))
    if (treffer) return treffer.id
  }
  return modelle[0]?.id ?? ''
}

// Bei Gemini: das neueste normale "Flash"-Modell (schnell, großzügiges Gratis-Limit)
function besterGemini(modelle: ModellInfo[]): string {
  const version = (id: string) => Number(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0)
  const sortiert = (liste: ModellInfo[]) => [...liste].sort((a, b) => version(b.id) - version(a.id))
  const flash = modelle.filter((m) => /^gemini-[\d.]+-flash/.test(m.id) && !/image|tts|live|audio|thinking/.test(m.id))
  const stabil = flash.filter((m) => !/lite|preview|exp|\d{3,}$/.test(m.id))
  const wahl = sortiert(stabil)[0] ?? sortiert(flash.filter((m) => !/lite/.test(m.id)))[0] ?? sortiert(flash)[0]
  return wahl?.id ?? ''
}

// Wählt aus der Liste je ein Modell für Text und für Bilder ("" = keine Bilder möglich)
export function waehleModelle(id: AnbieterId, modelle: ModellInfo[]): { modell: string; bildModell: string } {
  if (id === 'gemini') {
    const m = besterGemini(modelle)
    return { modell: m, bildModell: m }
  }
  const vorlieben = VORLIEBEN[id]
  const mitBild = modelle.filter((m) => m.bild)
  return {
    modell: nachVorliebe(modelle, vorlieben),
    bildModell: mitBild.length ? nachVorliebe(mitBild, vorlieben) : '',
  }
}

// Liste für die Auswahl in den Einstellungen: empfohlene Modelle zuerst, dann der Rest nach Name.
export function modelleFuerAuswahl(id: AnbieterId, modelle: ModellInfo[]): ModellInfo[] {
  const rang = (m: ModellInfo) => {
    if (id === 'gemini') return /flash/.test(m.id) && !/lite|preview|exp/.test(m.id) ? 0 : /pro/.test(m.id) ? 1 : 2
    const i = VORLIEBEN[id].findIndex((muster) => muster.test(m.id))
    return i === -1 ? 99 : i
  }
  return [...modelle].sort((a, b) => rang(a) - rang(b) || b.id.localeCompare(a.id))
}
