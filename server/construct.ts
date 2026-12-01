// AI-konstruktören: tar en beskrivning eller en hel plan och ber Claude rita
// den i appens ritningsformat. Körs på servern (din dator), så att
// API-nyckeln aldrig skickas till webbläsaren.

import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { type Drawing, DrawingFormatError, parseDrawing } from '../src/model'

export const MODEL = 'claude-opus-5-5'

// Formatet som AI:n måste svara i. Samma delar som i src/model.ts.
const base = {
  name: z.string().describe('Delens namn på svenska, t.ex. "Sidogavel vänster" eller "Hål Ø8"'),
  material: z
    .string()
    .describe('Köpbart material med dimension, t.ex. "Regel 45×95 C24" eller "Plywood 12 mm". Tom sträng för hål.'),
}
const ShapeSchema = z.union([
  z.object({
    type: z.literal('rect'),
    ...base,
    x: z.number().describe('Övre vänstra hörnet, mm'),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  }),
  z.object({ type: z.literal('circle'), ...base, cx: z.number(), cy: z.number(), r: z.number() }),
  z.object({ type: z.literal('line'), ...base, x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }),
])

export const ConstructionSchema = z.object({
  name: z.string().describe('Kort namn på ritningen'),
  summary: z.string().describe('En till två meningar på svenska om vad som ritats'),
  assumptions: z.array(z.string()).describe('Varje val du gjort som inte stod i beskrivningen, på svenska'),
  shapes: z.array(ShapeSchema),
})

export const SYSTEM_PROMPT = `You are an experienced design engineer working inside Byygg, a 2D drawing tool. The user describes something they want to build, either in one sentence or as a detailed plan. Construct it completely as a 2D technical drawing, choosing every dimension and material yourself where the user has not given one. The user is often a beginner, so they rely on you to make sensible engineering choices.

Drawing format:
- All coordinates and sizes are in millimetres. The origin (0, 0) is the top-left corner, x grows to the right and y grows downward (like a screen). Start the drawing near the origin.
- "rect": x, y is the top-left corner, plus width and height. Use it for boards, studs, sheets and plates seen from the side.
- "circle": centre cx, cy and radius r. Use it for holes, round bars seen end-on, wheels.
- "line": from (x1, y1) to (x2, y2). Use it sparingly, for things like cables, diagonal braces drawn as a centre line, or ground level.

How to construct:
- Draw the view that best shows how the object is built, normally the front view. If the user asks for several views, or the object cannot be understood from one, draw each view as a separate group placed side by side with at least 150 mm of empty space between them, and start each part's name with the view, e.g. "Framifrån: Sidogavel".
- Each physical part is its own shape with its true size, so that a material list can be counted from the drawing. Parts that are joined should touch exactly; do not let them overlap unless one really sits in front of the other.
- Follow every measurement the user gives exactly. For everything else, use realistic standard sizes that can be bought at a Swedish building or hardware store (e.g. reglar 45×45, 45×70, 45×95, 45×120; plywood and MDF 12/15/18 mm; stålplåt 1/2/3/5 mm; skruvar and bultar M6/M8/M10) and dimension parts so the object is strong enough for its stated use.
- "material" names something you can buy, including its dimension and grade when relevant, written the way a Swedish store would, e.g. "Regel 45×95 C24", "Plywood björk 18 mm", "Stålplåt 3 mm". Use exactly the same text for parts made of the same material so they can be summed. Holes have an empty material.
- Give every part a short, clear Swedish name.
- In "assumptions", list in Swedish each choice you made that was not in the user's description (overall size, material, thickness, spacing, how parts are joined). Be concrete: "Jag valde reglar 45×95 eftersom hyllan ska bära böcker".
- Keep the drawing under 300 shapes. If the object would need more, simplify repeated details and say so in the assumptions.
- If the request is not something that can be drawn, return an empty shapes list and explain why in the summary.

Write all human-readable text (name, summary, assumptions, part names) in Swedish.`

export interface ConstructRequest {
  prompt: string
}

export interface ConstructResult {
  drawing: Drawing
  summary: string
  assumptions: string[]
}

/** Fel som är säkra att visa för användaren som de är. */
export class ConstructError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

export const MAX_PROMPT_CHARS = 20_000

export function readRequest(body: unknown): ConstructRequest {
  const prompt = typeof body === 'object' && body !== null ? (body as { prompt?: unknown }).prompt : undefined
  if (typeof prompt !== 'string' || prompt.trim() === '') {
    throw new ConstructError('Skriv vad du vill att AI:n ska konstruera.')
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    throw new ConstructError(`Beskrivningen är för lång (max ${MAX_PROMPT_CHARS.toLocaleString('sv-SE')} tecken).`)
  }
  return { prompt: prompt.trim() }
}

/** Den del av klienten som används. Gör det lätt att testa utan riktiga API-anrop. */
export type ParseClient = Pick<Anthropic['beta']['messages'], 'parse'>

export async function construct(client: ParseClient, req: ConstructRequest): Promise<ConstructResult> {
  let response
  try {
    response = await client.parse({
      model: MODEL,
      max_tokens: 16000,
      // Konstruktion kräver att modellen tänker igenom mått och hållfasthet.
      output_config: { effort: 'high', format: betaZodOutputFormat(ConstructionSchema) },
      // Om modellen av säkerhetsskäl avböjer, låt API:t prova en reservmodell.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: req.prompt }],
    })
  } catch (err) {
    throw toConstructError(err)
  }

  if (response.stop_reason === 'refusal') {
    throw new ConstructError('AI:n avböjde att konstruera det här. Prova att beskriva det på ett annat sätt.', 422)
  }
  if (response.stop_reason === 'max_tokens') {
    throw new ConstructError('Ritningen blev för stor för ett svar. Prova att dela upp den i mindre delar.', 422)
  }
  const out = response.parsed_output
  if (!out) {
    throw new ConstructError('AI:n svarade inte med en giltig ritning. Försök igen.', 502)
  }

  let drawing: Drawing
  try {
    drawing = parseDrawing({ name: out.name, shapes: out.shapes })
  } catch (err) {
    const detail = err instanceof DrawingFormatError ? ` (${err.message})` : ''
    throw new ConstructError(`AI:ns ritning innehöll fel${detail}. Försök igen.`, 502)
  }

  return { drawing, summary: out.summary, assumptions: out.assumptions }
}

function toConstructError(err: unknown): ConstructError {
  if (err instanceof Anthropic.AuthenticationError) {
    return new ConstructError('API-nyckeln fungerar inte. Kontrollera ANTHROPIC_API_KEY i filen .env.local.', 401)
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return new ConstructError('API-nyckeln saknar behörighet. Kontrollera kontot på console.anthropic.com.', 403)
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new ConstructError('För många förfrågningar just nu. Vänta en minut och försök igen.', 429)
  }
  if (err instanceof Anthropic.BadRequestError) {
    // Vanligast: slut på pengar på kontot.
    return new ConstructError(`AI-tjänsten nekade förfrågan: ${err.message}`, 400)
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new ConstructError('Kunde inte nå AI-tjänsten. Kontrollera internetanslutningen.', 503)
  }
  if (err instanceof Anthropic.APIError) {
    return new ConstructError(`AI-tjänsten svarade med ett fel (${err.status}). Försök igen om en stund.`, 502)
  }
  return new ConstructError('Något gick fel när AI:n skulle konstruera. Försök igen.', 500)
}
