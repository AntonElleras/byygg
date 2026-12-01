// Serverfunktion på Vercel: POST /api/construct.
// Nyckeln (ANTHROPIC_API_KEY) och lösenordet (APP_PASSWORD) läggs in som
// miljövariabler i Vercel och finns bara på servern, aldrig i webbläsaren.

import { PASSWORD_HEADER, handleConstruct } from '../server/handler.js'

async function respond(request: Request): Promise<Response> {
  const out = await handleConstruct({
    method: request.method,
    password: request.headers.get(PASSWORD_HEADER),
    bodyText: request.method === 'POST' ? await request.text() : '',
    apiKey: process.env.ANTHROPIC_API_KEY,
    appPassword: process.env.APP_PASSWORD,
    requirePassword: true,
  })
  return Response.json(out.body, { status: out.status })
}

export const POST = respond
export const GET = respond
