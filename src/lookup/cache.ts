import { validDims, type Product } from './types'

export const CACHE_KEY = 'gift-wrap-calculator:products'

export interface ProductCache {
  version: 1
  products: Record<string, Product>
}

export const emptyCache = (): ProductCache => ({ version: 1, products: {} })

export const getProduct = (c: ProductCache, key: string): Product | undefined => c.products[key]

/**
 * Add a product, returning a new cache. A person's entry always wins: provider
 * data never replaces a user-verified entry, but a user entry replaces anything.
 */
export function putProduct(cache: ProductCache, product: Product): ProductCache {
  const existing = cache.products[product.key]
  if (existing?.userVerified && !product.userVerified) return cache
  return { ...cache, products: { ...cache.products, [product.key]: product } }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const SOURCES = ['manual', 'brickset', 'upcitemdb', 'bricklink']
const CONFIDENCES = ['verified', 'high', 'medium', 'low']

/** Rebuild a cache from stored text, dropping any entry that is malformed. */
export function parseCache(text: string | null): ProductCache {
  if (!text) return emptyCache()
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return emptyCache()
  }
  if (!isObj(raw) || raw.version !== 1 || !isObj(raw.products)) return emptyCache()
  const out = emptyCache()
  for (const [key, p] of Object.entries(raw.products)) {
    if (!isObj(p) || p.key !== key || typeof p.name !== 'string') continue
    const dims = isObj(p.dims)
      ? { lengthMm: p.dims.lengthMm as number, widthMm: p.dims.widthMm as number, heightMm: p.dims.heightMm as number }
      : undefined
    if (!validDims(dims)) continue
    if (!SOURCES.includes(p.source as string) || !CONFIDENCES.includes(p.confidence as string)) continue
    out.products[key] = {
      key,
      name: p.name,
      dims,
      source: p.source as Product['source'],
      confidence: p.confidence as Product['confidence'],
      retrievedAt: typeof p.retrievedAt === 'string' ? p.retrievedAt : '',
      userVerified: p.userVerified === true,
    }
  }
  return out
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

export function loadCache(store: Store | undefined = globalThis.localStorage): ProductCache {
  try {
    return parseCache(store?.getItem(CACHE_KEY) ?? null)
  } catch {
    return emptyCache()
  }
}

/** Returns false if the browser refused the write. */
export function saveCache(cache: ProductCache, store: Store | undefined = globalThis.localStorage): boolean {
  try {
    store?.setItem(CACHE_KEY, JSON.stringify(cache))
    return !!store
  } catch {
    return false
  }
}
