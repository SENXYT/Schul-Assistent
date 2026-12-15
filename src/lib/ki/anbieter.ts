// Die KI-Anbieter und wie man mit ihnen spricht.
// Groq, Mistral und OpenRouter sprechen alle das gleiche "OpenAI-Format",
// nur Gemini (Google) hat ein eigenes Format.

export type AnbieterId = 'gemini' | 'groq' | 'mistral' | 'openrouter'

export interface AnbieterInfo {
  id: AnbieterId
  name: string
  schluesselLink: string // wo man kostenlos einen API-Schlüssel bekommt
  standardModell: string // für Text
  standardBildModell: string // für Fragen mit Bild ("" = kann keine Bilder)
}

export const ANBIETER: AnbieterInfo[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    schluesselLink: 'https://aistudio.google.com/apikey',
    standardModell: 'gemini-2.5-flash',
    standardBildModell: 'gemini-2.5-flash',
  },
  {
    id: 'groq',
    name: 'Groq',
    schluesselLink: 'https://console.groq.com/keys',
    standardModell: 'llama-3.3-70b-versatile',
    standardBildModell: 'meta-llama/llama-4-scout-17b-16e-instruct',
  },
  {
    id: 'mistral',
    name: 'Mistral',
    schluesselLink: 'https://console.mistral.ai/api-keys',
    standardModell: 'mistral-small-latest',
    standardBildModell: 'mistral-small-latest',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    schluesselLink: 'https://openrouter.ai/keys',
    standardModell: 'meta-llama/llama-3.3-70b-instruct:free',
    standardBildModell: 'google/gemma-3-27b-it:free',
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
