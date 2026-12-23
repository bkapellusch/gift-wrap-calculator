import { bricksetSetToResult } from './mappers'
import type { ProductProvider, ProviderResult } from './types'

/** Served by the Vite dev and preview server (server/bricksetProxy.ts), which calls Brickset for us. */
export const BRICKSET_PROXY_URL = '/api/brickset/getSets'

/**
 * Brickset lookup by LEGO set number. The browser cannot call Brickset itself
 * (Brickset sends no CORS headers), so this talks to the app's own server, which
 * forwards the request. A key typed into the page is sent along only as a
 * fallback for when the server has none in its environment.
 * Brickset cannot search by barcode, so only set numbers are supported.
 */
export function createBricksetProvider(
  getKey: () => string,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): ProductProvider {
  return {
    id: 'brickset',
    supports: (kind) => kind === 'lego',
    async lookup(key): Promise<ProviderResult> {
      if (key.kind !== 'lego') return { status: 'not-found' }
      const apiKey = getKey().trim()

      let res: Response
      try {
        res = await fetchImpl(BRICKSET_PROXY_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ setNumber: key.setNumber, ...(apiKey ? { apiKey } : {}) }),
        })
      } catch {
        return { status: 'unavailable', message: 'could not reach the app server (is it running?)' }
      }

      const text = await res.text()
      let body: { status?: unknown; message?: unknown; sets?: unknown } | undefined
      try {
        body = JSON.parse(text)
      } catch {
        body = undefined
      }

      if (res.status === 404 && !body)
        return { status: 'unavailable', message: 'lookup only works while the app is run with "npm run dev" (or "npm run preview")' }
      if (res.status === 403)
        return { status: 'unavailable', message: 'Brickset refused the request (HTTP 403, possibly its bot protection)' }
      if (!body) return { status: 'unavailable', message: res.ok ? 'Brickset sent a reply that is not JSON' : `lookup failed (HTTP ${res.status})` }

      if (body.status !== 'success') {
        const msg = typeof body.message === 'string' ? body.message : 'Brickset reported an error'
        if (res.status === 401 || /^no .*key/i.test(msg)) return { status: 'unavailable', message: msg }
        if (/limit/i.test(msg)) return { status: 'rate-limited', message: 'Brickset daily limit reached' }
        if (/key/i.test(msg)) return { status: 'unavailable', message: 'Brickset rejected the API key' }
        return { status: 'unavailable', message: msg }
      }
      const first = Array.isArray(body.sets) ? body.sets[0] : undefined
      return first ? bricksetSetToResult(first) : { status: 'not-found' }
    },
  }
}
