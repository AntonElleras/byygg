// AI-konstruktören: tar en beskrivning eller en hel plan och ber Claude rita
// den i appens ritningsformat. Körs på servern (din dator), så att
// API-nyckeln aldrig skickas till webbläsaren.

import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { CATEGORIES, type Drawing, DrawingFormatError, parseDrawing } from '../src/model.js'

export const MODEL = 'claude-opus-5-5'

// Formatet som AI:n måste svara i. Samma delar som i src/model.ts.
const PartSchema = z.object({
  name: z.string().describe('Delens namn på svenska, t.ex. "Sidovägg vänster" eller "Partikelsensor"'),
  category: z.enum(CATEGORIES),
  kind: z.enum(['box', 'cylinder']),
  axis: z.enum(['x', 'y', 'z']).describe('För cylindrar: längs vilken axel den ligger. Sätt "z" för lådor.'),
  spec: z.string().describe('Konkret modell eller specifikation, t.ex. "Plantower PMS5003" eller "TT-motor 6 V 1:48". Tom för enkla byggdelar.'),
  material: z.string().describe('Material, t.ex. "Plywood björk 6 mm" eller "PLA (3D-utskrift)". Tom för köpta komponenter.'),
  price: z.number().describe('Ungefärligt pris per styck i kronor'),
  x: z.number(),
  y: z.number(),
  z: z.number(),
  sx: z.number(),
  sy: z.number(),
  sz: z.number(),
})

export const ConstructionSchema = z.object({
  name: z.string().describe('Kort namn på konstruktionen'),
  summary: z.string().describe('Två till fyra meningar på svenska om vad konstruktionen gör och hur den fungerar'),
  assumptions: z.array(z.string()).describe('Varje val du gjort som inte stod i beskrivningen, på svenska'),
  parts: z.array(PartSchema),
  connections: z
    .array(z.object({ from: z.string(), to: z.string(), description: z.string() }))
    .describe('Elektriska kopplingar och viktiga mekaniska förbindelser, med stift och spänning'),
  assembly: z.array(z.string()).describe('Monteringssteg i ordning, på svenska'),
})

export const SYSTEM_PROMPT = `You are an experienced product designer and mechatronics engineer working inside Byygg, a 3D design tool for makers. The user describes something they want to build, either in one sentence or as a detailed plan. Typical projects are electronic devices (air-quality monitors, sensors, small appliances such as air purifiers) and robots, often controlled by a microcontroller or a small computer running AI. Design the whole thing completely from that one description: enclosure or frame, every real component, how it is wired, and how to assemble it. The user is a beginner, so they rely on you to make every engineering choice they did not make.

Coordinate system and part format:
- Millimetres. x is width (to the right), y is depth (away from the viewer looking at the front), z is height (up). Place the object on the ground (lowest z = 0) with its front-left-bottom corner near the origin.
- Every part is an axis-aligned "box" or "cylinder", described by its minimum corner (x, y, z) and its size (sx, sy, sz) along each axis.
- For a cylinder, "axis" is the direction it runs along; its size along that axis is its length and the other two sizes are both its diameter. Wheels on a robot normally run along x (the axle direction).
- Parts are placed where they really sit inside the assembled object. A component mounted inside an enclosure lies within the enclosure walls; walls, lids and floors are separate parts that touch exactly at their edges. Avoid overlaps except where a part really passes through another (shafts, screws).

What to include:
- The structure: enclosure walls, base plates, frames, brackets, lids, mounting plates. Choose a realistic material and thickness for each (e.g. "PLA (3D-utskrift)" 2–3 mm walls, "Plywood björk" 4/6/9 mm, "Akrylplast" 3 mm, "Aluminiumprofil 20×20").
- Every real component, modelled with its true outer dimensions and named by an actual commonly available model in "spec", for example: microcontrollers (ESP32 DevKitC, Raspberry Pi Pico W, Arduino Nano), single-board computers for AI (Raspberry Pi 5 with Hailo AI Kit, NVIDIA Jetson Orin Nano), sensors (Plantower PMS5003, Sensirion SCD41, Bosch BME680, HC-SR04, VL53L1X, Raspberry Pi Camera Module 3), displays (SSD1306 0,96" OLED, 2,8" ILI9341 TFT), motors (TT-motor 6 V 1:48, N20 6 V, NEMA 17, MG996R / SG90 servo), motor drivers (TB6612FNG, L298N, DRV8825), fans (Noctua NF-A8 5 V, 40 mm 5 V fläkt), filters (HEPA H13 with its real size), power (18650 Li-ion with holder, 2S LiPo, USB-C PD trigger, LM2596 or MP1584 buck converter), wheels, castors, bearings, standoffs and connectors. Pick components that work together electrically (voltages, currents, logic levels) and that are strong enough for the job.
- Fasteners and small items that need to be bought: screws, nuts, standoffs, cable ties, wires. Model screws as small cylinders where they sit, or as one representative part each if there are many identical ones.
- "price": a realistic price per piece in Swedish kronor at typical Swedish retailers (Electrokit, Kjell & Company, Biltema, Clas Ohlson, Bauhaus). Use 0 only if you really cannot estimate it.
- "category": stomme (structure), mekanik (motors, wheels, gears, bearings, shafts), elektronik (boards, sensors, displays, batteries, wiring), fläkt/filter (fans, filters, ducts), fästelement (screws, nuts, standoffs), övrigt.
- Identical parts are separate entries with the same name, spec and material so they can be counted.

Also provide:
- "connections": every electrical connection between components, naming the pins and voltages ("PMS5003 TX → ESP32 GPIO16 (RX2), 5 V och GND från USB"), plus important mechanical links. Use the part names in "from" and "to".
- "assembly": clear, numbered-order steps a beginner can follow, including what to 3D-print or cut first.
- "assumptions": every choice you made that the user did not specify (size, components, power source, materials, why), concrete and short.
- "summary": what the device does and how it works.

Follow every measurement and component the user gives exactly. Keep the model under 250 parts by representing very small repeated details once. If the request cannot be built, return an empty parts list and explain why in the summary.

Write all human-readable text (names, summary, assumptions, connections, assembly) in Swedish. Keep model numbers and pin names as they are.`

export interface ConstructRequest {
  prompt: string
}

export interface ConstructResult {
  drawing: Drawing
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
export type StreamClient = Pick<Anthropic['beta']['messages'], 'stream'>

export async function construct(client: StreamClient, req: ConstructRequest): Promise<ConstructResult> {
  let response
  try {
    // Strömmat anrop: stora konstruktioner kan ta flera minuter och bli långa.
    response = await client
      .stream({
        model: MODEL,
        max_tokens: 64000,
        // Konstruktion kräver att modellen tänker igenom mått, el och hållfasthet.
        output_config: { effort: 'high', format: betaZodOutputFormat(ConstructionSchema) },
        // Om modellen av säkerhetsskäl avböjer, låt API:t prova en reservmodell.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: req.prompt }],
      })
      .finalMessage()
  } catch (err) {
    throw toConstructError(err)
  }

  if (response.stop_reason === 'refusal') {
    throw new ConstructError('AI:n avböjde att konstruera det här. Prova att beskriva det på ett annat sätt.', 422)
  }
  if (response.stop_reason === 'max_tokens') {
    throw new ConstructError('Konstruktionen blev för stor för ett svar. Prova att dela upp den i mindre delar.', 422)
  }
  const out = response.parsed_output
  if (!out) {
    throw new ConstructError('AI:n svarade inte med en giltig konstruktion. Försök igen.', 502)
  }

  let drawing: Drawing
  try {
    drawing = parseDrawing(out)
  } catch (err) {
    const detail = err instanceof DrawingFormatError ? ` (${err.message})` : ''
    throw new ConstructError(`AI:ns konstruktion innehöll fel${detail}. Försök igen.`, 502)
  }
  return { drawing }
}

function toConstructError(err: unknown): ConstructError {
  if (err instanceof Anthropic.AuthenticationError) {
    return new ConstructError('API-nyckeln fungerar inte. Kontrollera ANTHROPIC_API_KEY (i .env.local på datorn eller under Environment Variables i Vercel).', 401)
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
