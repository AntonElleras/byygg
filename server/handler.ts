// Gemensam hantering av POST /api/construct, både för utvecklingsservern
// (npm run dev) och för serverfunktionen på Vercel (api/construct.ts).

import Anthropic from '@anthropic-ai/sdk'
import { createHash, timingSafeEqual } from 'node:crypto'
import { ConstructError, MAX_PROMPT_CHARS, type StreamClient, construct, readRequest } from './construct.js'

export const PASSWORD_HEADER = 'x-byygg-password'

/** Största tillåtna förfrågan i byte. */
export const MAX_BODY_BYTES = MAX_PROMPT_CHARS * 4 + 10_000

export interface HandlerInput {
  method: string | undefined
  /** Lösenordet som webbläsaren skickade, eller null. */
  password: string | null
  /** Förfrågans text (JSON). */
  bodyText: string
  apiKey: string | undefined
  /** Lösenordet som krävs. Tomt = inget lösenord krävs. */
  appPassword: string | undefined
  /** På nätet måste ett lösenord vara satt, annars kan vem som helst använda din nyckel. */
  requirePassword: boolean
}

export interface HandlerOutput {
  status: number
  body: Record<string, unknown>
}

function samePassword(a: string, b: string): boolean {
  // Jämför hashar i konstant tid så att lösenordet inte kan gissas tecken för tecken.
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}

export async function handleConstruct(
  input: HandlerInput,
  makeClient: (apiKey: string) => StreamClient = (apiKey) => new Anthropic({ apiKey }).beta.messages,
): Promise<HandlerOutput> {
  if (input.method !== 'POST') return { status: 405, body: { error: 'Använd POST.' } }

  if (input.requirePassword && !input.appPassword) {
    return {
      status: 500,
      body: {
        error:
          'Appen saknar lösenord. Lägg till miljövariabeln APP_PASSWORD i Vercel (Settings → Environment Variables) och publicera om.',
      },
    }
  }
  if (input.appPassword && (!input.password || !samePassword(input.password, input.appPassword))) {
    return {
      status: 401,
      body: {
        error: input.password ? 'Fel lösenord. Försök igen.' : 'Skriv in appens lösenord för att använda AI:n.',
        needPassword: true,
      },
    }
  }

  if (!input.apiKey) {
    return {
      status: 500,
      body: {
        error: input.requirePassword
          ? 'Ingen API-nyckel hittades. Lägg till ANTHROPIC_API_KEY i Vercel (Settings → Environment Variables) och publicera om.'
          : 'Ingen API-nyckel hittades. Skapa filen .env.local i projektmappen med raden ANTHROPIC_API_KEY=din-nyckel och starta om med npm run dev.',
      },
    }
  }

  if (Buffer.byteLength(input.bodyText, 'utf8') > MAX_BODY_BYTES) {
    return { status: 413, body: { error: 'Förfrågan är för stor.' } }
  }

  try {
    let json: unknown
    try {
      json = JSON.parse(input.bodyText)
    } catch {
      throw new ConstructError('Ogiltig förfrågan.')
    }
    const req = readRequest(json)
    const started = Date.now()
    const result = await construct(makeClient(input.apiKey), req)
    console.log(
      `[byygg] Konstruerade "${result.drawing.name}" med ${result.drawing.parts.length} delar på ${Math.round((Date.now() - started) / 1000)} s`,
    )
    return { status: 200, body: { ...result } }
  } catch (err) {
    if (err instanceof ConstructError) return { status: err.status, body: { error: err.message } }
    console.error('[byygg]', err)
    return { status: 500, body: { error: 'Något gick fel på servern.' } }
  }
}
