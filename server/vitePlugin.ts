// Lägger till adressen POST /api/construct i utvecklingsservern (npm run dev).
// Webbläsaren skickar beskrivningen hit, och servern pratar med Claude med
// nyckeln från .env.local. Nyckeln lämnar alltså aldrig din dator.

import Anthropic from '@anthropic-ai/sdk'
import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'
import { ConstructError, MAX_PROMPT_CHARS, construct, readRequest } from './construct'

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_PROMPT_CHARS * 4 + 10_000) throw new ConstructError('Förfrågan är för stor.', 413)
    chunks.push(chunk as Buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ConstructError('Ogiltig förfrågan.')
  }
}

export function aiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'byygg-ai',
    configureServer(server) {
      server.middlewares.use('/api/construct', async (req, res) => {
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(body))
        }
        if (req.method !== 'POST') return send(405, { error: 'Använd POST.' })

        const apiKey = env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY
        if (!apiKey) {
          return send(500, {
            error:
              'Ingen API-nyckel hittades. Skapa filen .env.local i projektmappen med raden ANTHROPIC_API_KEY=din-nyckel och starta om med npm run dev.',
          })
        }

        try {
          const body = readRequest(await readJson(req))
          const client = new Anthropic({ apiKey })
          const started = Date.now()
          const result = await construct(client.beta.messages, body)
          console.log(
            `[byygg] Konstruerade "${result.drawing.name}" med ${result.drawing.shapes.length} delar på ${Math.round((Date.now() - started) / 1000)} s`,
          )
          send(200, result)
        } catch (err) {
          if (err instanceof ConstructError) return send(err.status, { error: err.message })
          console.error('[byygg]', err)
          send(500, { error: 'Något gick fel på servern.' })
        }
      })
    },
  }
}
