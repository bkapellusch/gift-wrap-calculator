import { parseLookupInput } from './codes'
import { getProduct, putProduct, type ProductCache } from './cache'
import { validDims, type LookupKey, type Product, type ProductProvider, type Source } from './types'

export type LookupOutcome =
  | { status: 'invalid-input'; message: string }
  | { status: 'found'; product: Product; fromCache: boolean }
  /** A source knew the product but had no usable box size. */
  | { status: 'no-dimensions'; key: LookupKey; name: string }
  | { status: 'not-found'; key: LookupKey; searched: Source[] }
  /** Every source that could answer failed or was rate limited. */
  | { status: 'unavailable'; key: LookupKey; messages: string[] }

export interface LookupResult {
  outcome: LookupOutcome
  /** The cache to keep: unchanged unless a provider supplied new dimensions. */
  cache: ProductCache
}

/**
 * Look a barcode or LEGO set number up: cache first, then each provider in order.
 * Never throws; every failure becomes an outcome the UI can show, and manual
 * entry is always still possible. Only results with usable dimensions are cached.
 */
export async function lookupProduct(
  input: string,
  opts: { providers: ProductProvider[]; cache: ProductCache; now?: () => Date },
): Promise<LookupResult> {
  const parsed = parseLookupInput(input)
  if (!parsed.ok) return { outcome: { status: 'invalid-input', message: parsed.message }, cache: opts.cache }
  const key = parsed.key

  const hit = getProduct(opts.cache, key.cacheKey)
  if (hit) return { outcome: { status: 'found', product: hit, fromCache: true }, cache: opts.cache }

  const searched: Source[] = []
  const messages: string[] = []
  let nameOnly: string | undefined
  let failures = 0

  for (const provider of opts.providers) {
    if (!provider.supports(key.kind)) continue
    searched.push(provider.id)
    let result
    try {
      result = await provider.lookup(key)
    } catch (e) {
      failures++
      messages.push(`${provider.id}: ${e instanceof Error ? e.message : 'request failed'}`)
      continue
    }
    if (result.status === 'rate-limited' || result.status === 'unavailable') {
      failures++
      messages.push(`${provider.id}: ${result.message ?? (result.status === 'rate-limited' ? 'daily limit reached' : 'unavailable')}`)
    } else if (result.status === 'found') {
      if (validDims(result.dims)) {
        const product: Product = {
          key: key.cacheKey,
          name: result.name,
          dims: result.dims,
          source: provider.id,
          confidence: result.confidence,
          retrievedAt: (opts.now?.() ?? new Date()).toISOString(),
          userVerified: false,
        }
        return { outcome: { status: 'found', product, fromCache: false }, cache: putProduct(opts.cache, product) }
      }
      nameOnly ??= result.name
    }
  }

  if (nameOnly) return { outcome: { status: 'no-dimensions', key, name: nameOnly }, cache: opts.cache }
  if (searched.length > 0 && failures === searched.length)
    return { outcome: { status: 'unavailable', key, messages }, cache: opts.cache }
  return { outcome: { status: 'not-found', key, searched }, cache: opts.cache }
}
