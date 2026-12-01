import { describe, expect, it, vi } from 'vitest'
import type { StreamClient } from './construct'
import { type HandlerInput, handleConstruct } from './handler'

const okOutput = {
  name: 'Låda',
  summary: '',
  assumptions: [],
  parts: [{ name: 'Låda', category: 'stomme', kind: 'box', axis: 'z', spec: '', material: '', price: 0, x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1 }],
  connections: [],
  assembly: [],
}

function client() {
  const stream = vi.fn(() => ({ finalMessage: async () => ({ stop_reason: 'end_turn', parsed_output: okOutput }) }))
  return { make: vi.fn(() => ({ stream }) as unknown as StreamClient), stream }
}

const base: HandlerInput = {
  method: 'POST',
  password: null,
  bodyText: JSON.stringify({ prompt: 'En låda' }),
  apiKey: 'sk-test',
  appPassword: undefined,
  requirePassword: false,
}

describe('handleConstruct', () => {
  it('konstruerar utan lösenord lokalt', async () => {
    const c = client()
    const out = await handleConstruct(base, c.make)
    expect(out.status).toBe(200)
    expect(c.make).toHaveBeenCalledWith('sk-test')
  })

  it('vägrar på nätet om inget lösenord är inställt, utan att anropa AI:n', async () => {
    const c = client()
    const out = await handleConstruct({ ...base, requirePassword: true }, c.make)
    expect(out.status).toBe(500)
    expect(out.body.error).toMatch(/APP_PASSWORD/)
    expect(c.make).not.toHaveBeenCalled()
  })

  it('kräver rätt lösenord när ett är inställt', async () => {
    const c = client()
    const withPw = { ...base, appPassword: 'hemligt', requirePassword: true }
    expect((await handleConstruct(withPw, c.make)).status).toBe(401)
    const wrong = await handleConstruct({ ...withPw, password: 'fel' }, c.make)
    expect(wrong).toMatchObject({ status: 401, body: { needPassword: true } })
    expect(c.make).not.toHaveBeenCalled()
    expect((await handleConstruct({ ...withPw, password: 'hemligt' }, c.make)).status).toBe(200)
  })

  it('svarar begripligt på fel metod, saknad nyckel, trasig JSON och för stor förfrågan', async () => {
    const c = client()
    expect((await handleConstruct({ ...base, method: 'GET' }, c.make)).status).toBe(405)
    expect((await handleConstruct({ ...base, apiKey: undefined }, c.make)).body.error).toMatch(/\.env\.local/)
    expect((await handleConstruct({ ...base, bodyText: '{' }, c.make)).status).toBe(400)
    expect((await handleConstruct({ ...base, bodyText: 'a'.repeat(200_000) }, c.make)).status).toBe(413)
    expect(c.make).not.toHaveBeenCalled()
  })
})
