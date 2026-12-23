import type { IncomingMessage, ServerResponse } from 'node:http'

export interface ProxyResponse {
  status: number
  body: string
}

/** An error reply in the shape the app's lookup providers read. */
export const errorReply = (status: number, message: string): ProxyResponse => ({
  status,
  body: JSON.stringify({ status: 'error', code: 'PROXY_ERR', message }),
})

const MAX_BODY = 4096

/**
 * Connect-style middleware for the Vite dev and preview servers: read a small
 * request body, hand it to `handle`, and send back its JSON reply uncached.
 */
export function jsonPostMiddleware(handle: (req: { method: string; bodyText: string }) => Promise<ProxyResponse>) {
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
        ? errorReply(413, 'Request too large')
        : await handle({ method: req.method ?? '', bodyText: Buffer.concat(chunks).toString('utf8') })
      res.statusCode = out.status
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(out.body)
    })
  }
}
