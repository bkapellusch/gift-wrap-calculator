import { upcItemToResult } from './mappers'
import type { ProductProvider, ProviderResult } from './types'

/** Served by the Vite dev and preview server (server/upcitemdbProxy.ts), which calls UPCitemdb for us. */
export const UPCITEMDB_PROXY_URL = '/api/upcitemdb/lookup'

/**
 * UPCitemdb lookup by barcode, on its free plan: no key, about 100 lookups a
 * day and 6 a minute per IP address. UPCitemdb only allows browser requests
 * from its own site, so this talks to the app's own server, which forwards it.
 */
export function createUpcitemdbProvider(fetchImpl: typeof fetch = (...a) => fetch(...a)): ProductProvider {
  return {
    id: 'upcitemdb',
    supports: (kind) => kind === 'barcode',
    async lookup(key): Promise<ProviderResult> {
      if (key.kind !== 'barcode') return { status: 'not-found' }
      let res: Response
      try {
        res = await fetchImpl(UPCITEMDB_PROXY_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: key.code }),
        })
      } catch {
        return { status: 'unavailable', message: 'could not reach the app server (is it running?)' }
      }

      let body: { code?: unknown; message?: unknown; items?: unknown } | undefined
      try {
        body = JSON.parse(await res.text())
      } catch {
        body = undefined
      }
      if (res.status === 404 && !body)
        return { status: 'unavailable', message: 'lookup only works while the app is run with "npm run dev" (or "npm run preview")' }
      if (!body) return { status: 'unavailable', message: `UPCitemdb lookup failed (HTTP ${res.status})` }

      switch (body.code) {
        case 'OK': {
          const first = Array.isArray(body.items) ? body.items[0] : undefined
          return first ? upcItemToResult(first) : { status: 'not-found' }
        }
        case 'NOT_FOUND':
        case 'INVALID_UPC':
          return { status: 'not-found' }
        case 'EXCEED_LIMIT':
          return { status: 'rate-limited', message: 'UPCitemdb free daily limit (100 lookups) reached; try again tomorrow' }
        case 'TOO_FAST':
          return { status: 'rate-limited', message: 'too many UPCitemdb lookups in a short time; wait a minute and try again' }
        default:
          return { status: 'unavailable', message: typeof body.message === 'string' && body.message ? `UPCitemdb: ${body.message}` : `UPCitemdb lookup failed (HTTP ${res.status})` }
      }
    },
  }
}
