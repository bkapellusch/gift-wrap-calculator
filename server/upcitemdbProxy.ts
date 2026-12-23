import { errorReply, jsonPostMiddleware, type ProxyResponse } from './jsonPost'

export const UPCITEMDB_PROXY_PATH = '/api/upcitemdb/lookup'
/** The free plan: no key and no sign-up, limited per IP address. */
const UPSTREAM = 'https://api.upcitemdb.com/prod/trial/lookup'

/**
 * Forward one barcode lookup to UPCitemdb from the server side, because
 * UPCitemdb only lets its own website call it from a browser. Accepts only a
 * barcode of 8, 12, 13 or 14 digits, so it cannot be used to send arbitrary requests.
 */
export async function handleUpcitemdbRequest(
  req: { method: string; bodyText: string },
  opts: { fetchImpl?: typeof fetch } = {},
): Promise<ProxyResponse> {
  if (req.method !== 'POST') return errorReply(405, 'Use POST')
  let body: { code?: unknown }
  try {
    body = JSON.parse(req.bodyText)
  } catch {
    return errorReply(400, 'Request body must be JSON')
  }
  if (typeof body.code !== 'string' || !/^(\d{8}|\d{12,14})$/.test(body.code)) return errorReply(400, 'Invalid barcode')

  let res: Response
  try {
    res = await (opts.fetchImpl ?? fetch)(`${UPSTREAM}?upc=${body.code}`, { headers: { Accept: 'application/json' } })
  } catch {
    return errorReply(502, 'The server could not reach UPCitemdb')
  }
  return { status: res.status, body: await res.text() }
}

export const upcitemdbMiddleware = () => jsonPostMiddleware((req) => handleUpcitemdbRequest(req))
