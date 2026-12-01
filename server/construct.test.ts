import Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { ConstructError, type ParseClient, ConstructionSchema, MODEL, construct, readRequest } from './construct'

type Parsed = {
  stop_reason: string
  parsed_output: unknown
}

function fakeClient(result: Parsed | Error) {
  const parse = vi.fn(async () => {
    if (result instanceof Error) throw result
    return result
  })
  return { client: { parse } as unknown as ParseClient, parse }
}

const goodOutput = {
  name: 'Fästplåt',
  summary: 'En fästplåt med fyra hål.',
  assumptions: ['Jag valde 3 mm stålplåt.'],
  shapes: [
    { type: 'rect', name: 'Plåt', material: 'Stålplåt 3 mm', x: 0, y: 0, width: 80, height: 40 },
    { type: 'circle', name: 'Hål Ø5', material: '', cx: 10, cy: 10, r: 2.5 },
  ],
}

describe('readRequest', () => {
  it('kräver en beskrivning', () => {
    expect(() => readRequest({ prompt: '   ' })).toThrow(ConstructError)
    expect(() => readRequest(null)).toThrow(ConstructError)
    expect(readRequest({ prompt: ' En hylla ' })).toEqual({ prompt: 'En hylla' })
  })

  it('stoppar för långa beskrivningar', () => {
    expect(() => readRequest({ prompt: 'a'.repeat(20_001) })).toThrow(/för lång/)
  })
})

describe('construct', () => {
  it('skickar beskrivningen och returnerar en kontrollerad ritning', async () => {
    const { client, parse } = fakeClient({ stop_reason: 'end_turn', parsed_output: goodOutput })
    const res = await construct(client, { prompt: 'Fästplåt 80×40 med fyra hål' })

    expect(res.drawing.name).toBe('Fästplåt')
    expect(res.drawing.shapes).toHaveLength(2)
    expect(res.drawing.shapes.every((s) => s.id)).toBe(true)
    expect(res.assumptions).toEqual(['Jag valde 3 mm stålplåt.'])

    const params = (parse.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(params.model).toBe(MODEL)
    expect(params.messages).toEqual([{ role: 'user', content: 'Fästplåt 80×40 med fyra hål' }])
  })

  it('stoppar en ritning som inte går att använda', async () => {
    const bad = { ...goodOutput, shapes: [{ type: 'rect', name: '', material: '', x: 0, y: 0, width: -5, height: 1 }] }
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
