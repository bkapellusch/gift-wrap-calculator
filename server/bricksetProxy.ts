import type { IncomingMessage, ServerResponse } from 'node:http'

export const PROXY_PATH = '/api/brickset/getSets'
const UPSTREAM = 'https://brickset.com/api/v3.asmx/getSets'
const MAX_BODY = 4096

export interface ProxyResponse {
  status: number
  body: string
}

const json = (status: number, message: string): ProxyResponse => ({
  status,
  body: JSON.stringify({ status: 'error', message }),
})

/**
 * Forward one set-number lookup to Brickset from the server side, so the
 * browser never talks to Brickset (no CORS problem) and the key can stay in the
 * server's environment. Accepts only a validated set number, so it cannot be
 * used to send arbitrary requests. The key is never included in a response.
 */
export async function handleBricksetRequest(
  req: { method: string; bodyText: string },
  opts: { envKey: string; fetchImpl?: typeof fetch },
): Promise<ProxyResponse> {
  if (req.method !== 'POST') return json(405, 'Use POST')
  let body: { setNumber?: unknown; apiKey?: unknown }
  try {
    body = JSON.parse(req.bodyText)
  } catch {
    return json(400, 'Request body must be JSON')
  }
  if (typeof body.setNumber !== 'string' || !/^\d{3,7}-\d{1,2}$/.test(body.setNumber))
    return json(400, 'Invalid set number')

  const key = opts.envKey.trim() || (typeof body.apiKey === 'string' ? body.apiKey.trim() : '')
  if (!key) return json(401, 'No Brickset API key: set BRICKSET_API_KEY in .env.local and restart, or paste a key in Settings (the gear icon)')

  let res: Response
  try {
    res = await (opts.fetchImpl ?? fetch)(UPSTREAM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ apiKey: key, userHash: '', params: JSON.stringify({ setNumber: body.setNumber }) }),
    })
  } catch {
    return json(502, 'The server could not reach Brickset')
  }
  const text = (await res.text()).split(key).join('<key>')
  return { status: res.status, body: text }
}

/** Connect-style middleware around the handler, for the Vite dev and preview servers. */
export function bricksetMiddleware(getEnvKey: () => string) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = []
    let size = 0
    let tooBig = false
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) tooBig = true
      else chunks.push(c)
    })
    req.on('end', async () => {
      const out = tooBig
        ? json(413, 'Request too large')
        : await handleBricksetRequest(
            { method: req.method ?? '', bodyText: Buffer.concat(chunks).toString('utf8') },
            { envKey: getEnvKey() },
          )
      res.statusCode = out.status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(out.body)
    })
  }
}
