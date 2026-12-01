import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { ConstructError, ConstructionSchema, MODEL, type StreamClient, construct, readRequest } from './construct'

type Final = {
  stop_reason: string
  parsed_output: unknown
}

function fakeClient(result: Final | Error) {
  const stream = vi.fn(() => ({
    finalMessage: async () => {
      if (result instanceof Error) throw result
      return result
    },
  }))
  return { client: { stream } as unknown as StreamClient, stream }
}

const part = (over: Record<string, unknown>) => ({
  name: 'Del',
  category: 'stomme',
  kind: 'box',
  axis: 'z',
  spec: '',
  material: '',
  price: 0,
  x: 0,
  y: 0,
  z: 0,
  sx: 10,
  sy: 10,
  sz: 10,
  ...over,
})

const goodOutput = {
  name: 'Luftmätare',
  summary: 'Mäter partiklar och visar dem på en skärm.',
  assumptions: ['Jag valde ESP32 eftersom den har wifi.'],
  parts: [
    part({ name: 'Bottenplatta', material: 'PLA (3D-utskrift)', sx: 120, sy: 80, sz: 3 }),
    part({ name: 'Partikelsensor', category: 'elektronik', spec: 'Plantower PMS5003', price: 249, z: 3, sx: 50, sy: 38, sz: 21 }),
  ],
  connections: [{ from: 'Partikelsensor', to: 'ESP32', description: 'TX → GPIO16' }],
  assembly: ['Skriv ut bottenplattan.'],
}

describe('readRequest', () => {
  it('kräver en beskrivning', () => {
    expect(() => readRequest({ prompt: '   ' })).toThrow(ConstructError)
    expect(() => readRequest(null)).toThrow(ConstructError)
    expect(readRequest({ prompt: ' En robot ' })).toEqual({ prompt: 'En robot' })
  })

  it('stoppar för långa beskrivningar', () => {
    expect(() => readRequest({ prompt: 'a'.repeat(20_001) })).toThrow(/för lång/)
  })
})

describe('construct', () => {
  it('skickar beskrivningen och returnerar en kontrollerad konstruktion', async () => {
    const { client, stream } = fakeClient({ stop_reason: 'end_turn', parsed_output: goodOutput })
    const { drawing } = await construct(client, { prompt: 'En luftmätare' })

    expect(drawing.name).toBe('Luftmätare')
    expect(drawing.parts).toHaveLength(2)
    expect(drawing.parts.every((p) => p.id)).toBe(true)
    expect(drawing.parts[1]).toMatchObject({ spec: 'Plantower PMS5003', price: 249, category: 'elektronik' })
    expect(drawing.connections).toHaveLength(1)
    expect(drawing.assembly).toEqual(['Skriv ut bottenplattan.'])
    expect(drawing.assumptions).toEqual(['Jag valde ESP32 eftersom den har wifi.'])

    const params = (stream.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(params.model).toBe(MODEL)
    expect(params.messages).toEqual([{ role: 'user', content: 'En luftmätare' }])
  })

  it('stoppar en konstruktion som inte går att använda', async () => {
    const bad = { ...goodOutput, parts: [part({ sx: -5 })] }
    const { client } = fakeClient({ stop_reason: 'end_turn', parsed_output: bad })
    await expect(construct(client, { prompt: 'x' })).rejects.toThrow(/innehöll fel/)
  })

  it('förklarar när AI:n avböjer eller svaret blir för långt', async () => {
    await expect(construct(fakeClient({ stop_reason: 'refusal', parsed_output: null }).client, { prompt: 'x' })).rejects.toThrow(
      /avböjde/,
    )
    await expect(
      construct(fakeClient({ stop_reason: 'max_tokens', parsed_output: null }).client, { prompt: 'x' }),
    ).rejects.toThrow(/för stor/)
  })

  it('översätter API-fel till begripliga meddelanden', async () => {
    const authErr = new Anthropic.AuthenticationError(401, { type: 'error' }, 'invalid x-api-key', new Headers())
    const err = await construct(fakeClient(authErr).client, { prompt: 'x' }).catch((e) => e)
    expect(err).toBeInstanceOf(ConstructError)
    expect(err.status).toBe(401)
    expect(err.message).toMatch(/API-nyckeln/)
  })
})

describe('ConstructionSchema', () => {
  it('godtar AI:ns format', () => {
    expect(ConstructionSchema.safeParse(goodOutput).success).toBe(true)
  })
})
