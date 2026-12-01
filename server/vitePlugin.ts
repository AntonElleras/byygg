// Lägger till adressen POST /api/construct i utvecklingsservern (npm run dev).
// Webbläsaren skickar beskrivningen hit, och servern pratar med Claude med
// nyckeln från .env.local. Nyckeln lämnar alltså aldrig din dator.
// (På nätet gör api/construct.ts samma sak.)

import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'
import { MAX_BODY_BYTES, PASSWORD_HEADER, handleConstruct } from './handler.js'

async function readText(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    // Sluta läsa när förfrågan redan är för stor; handleConstruct svarar 413.
    if (size > MAX_BODY_BYTES + 1) break
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function aiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'byygg-ai',
    configureServer(server) {
      server.middlewares.use('/api/construct', async (req, res) => {
        const header = req.headers[PASSWORD_HEADER]
        const out = await handleConstruct({
          method: req.method,
          password: typeof header === 'string' ? header : null,
          bodyText: req.method === 'POST' ? await readText(req) : '',
          apiKey: env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
          appPassword: env.APP_PASSWORD || process.env.APP_PASSWORD,
          requirePassword: false,
        })
        res.statusCode = out.status
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.end(JSON.stringify(out.body))
      })
    },
  }
}
