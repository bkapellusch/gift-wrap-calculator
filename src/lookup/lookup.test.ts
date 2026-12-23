import { describe, expect, it } from 'vitest'
import { emptyCache, getProduct, parseCache, putProduct, loadCache, saveCache, CACHE_KEY } from './cache'
import { parseLookupInput } from './codes'
import { lookupProduct } from './lookup'
import { createBricksetProvider } from './brickset'
import { bricksetSetToResult } from './mappers'
import type { Dimensions, Product, ProductProvider, ProviderResult } from './types'

const dims: Dimensions = { lengthMm: 300, widthMm: 200, heightMm: 100 }
const product = (over: Partial<Product> = {}): Product => ({
  key: 'lego:75192-1',
  name: 'Set',
  dims,
  source: 'brickset',
  confidence: 'medium',
  retrievedAt: '2026-12-22T00:00:00.000Z',
  userVerified: false,
  ...over,
})
const fake = (id: ProductProvider['id'], result: ProviderResult | Error, kinds = ['lego']): ProductProvider => ({
  id,
  supports: (k) => kinds.includes(k),
  lookup: async () => {
    if (result instanceof Error) throw result
    return result
  },
})

describe('set number input', () => {
  it('reads LEGO set numbers, defaulting the variant to 1', () => {
    expect(parseLookupInput('75192')).toMatchObject({ ok: true, key: { kind: 'lego', setNumber: '75192-1', cacheKey: 'lego:75192-1' } })
    expect(parseLookupInput(' 75192-2 ')).toMatchObject({ ok: true, key: { kind: 'lego', setNumber: '75192-2' } })
  })

  it('explains what is accepted for anything else', () => {
    for (const bad of ['', '   ', 'hello', '12', '12345678', '75192-', '75192-123', '../x'])
      expect(parseLookupInput(bad), bad).toMatchObject({ ok: false })
    expect((parseLookupInput('hello') as { message: string }).message).toMatch(/set number/)
  })
})

describe('product cache', () => {
  it('stores and retrieves', () => {
    const c = putProduct(emptyCache(), product())
    expect(getProduct(c, 'lego:75192-1')?.name).toBe('Set')
  })

  it('never lets provider data replace a user-verified entry, but users can replace anything', () => {
    const mine = product({ name: 'Mine', userVerified: true, source: 'manual', confidence: 'verified' })
    let c = putProduct(emptyCache(), mine)
    c = putProduct(c, product({ name: 'Provider' }))
    expect(getProduct(c, mine.key)?.name).toBe('Mine')
    c = putProduct(putProduct(emptyCache(), product({ name: 'Provider' })), mine)
    expect(getProduct(c, mine.key)?.name).toBe('Mine')
  })

  it('round-trips and drops malformed entries', () => {
    const good = product()
    const text = JSON.stringify({
      version: 1,
      products: {
        [good.key]: good,
        'lego:1-1': { ...good, key: 'lego:1-1', dims: { lengthMm: -1, widthMm: 2, heightMm: 3 } },
        'lego:2-1': { ...good, key: 'wrong-key' },
        'lego:3-1': { ...good, key: 'lego:3-1', source: 'made-up' },
        'lego:4-1': 'junk',
      },
    })
    expect(Object.keys(parseCache(text).products)).toEqual([good.key])
    expect(parseCache('{bad')).toEqual(emptyCache())
    expect(parseCache(null)).toEqual(emptyCache())
    expect(parseCache('{"version":2}')).toEqual(emptyCache())
  })

  it('survives a blocked store', () => {
    const blocked = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
    expect(loadCache(blocked)).toEqual(emptyCache())
    expect(saveCache(emptyCache(), blocked)).toBe(false)
    const m = new Map<string, string>()
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
    expect(saveCache(putProduct(emptyCache(), product()), store)).toBe(true)
    expect(m.has(CACHE_KEY)).toBe(true)
    expect(getProduct(loadCache(store), 'lego:75192-1')).toBeDefined()
  })
})

describe('lookupProduct', () => {
  const fixedNow = () => new Date('2026-12-22T12:00:00Z')
  const found = (d?: Dimensions): ProviderResult => ({ status: 'found', name: 'Millennium Falcon', dims: d, confidence: 'medium' })

  it('reports invalid input without calling anyone', async () => {
    const { outcome } = await lookupProduct('nope', { providers: [fake('brickset', new Error('should not run'))], cache: emptyCache() })
    expect(outcome.status).toBe('invalid-input')
  })

  it('answers from the cache without calling providers', async () => {
    const cache = putProduct(emptyCache(), product())
    const { outcome } = await lookupProduct('75192', { providers: [fake('brickset', new Error('no'))], cache })
    expect(outcome).toMatchObject({ status: 'found', fromCache: true })
  })

  it('fetches from a provider, caches it, and stamps source and time', async () => {
    const r = await lookupProduct('75192-1', { providers: [fake('brickset', found(dims))], cache: emptyCache(), now: fixedNow })
    expect(r.outcome).toMatchObject({
      status: 'found',
      fromCache: false,
      product: { source: 'brickset', confidence: 'medium', userVerified: false, retrievedAt: '2026-12-22T12:00:00.000Z' },
    })
    expect(getProduct(r.cache, 'lego:75192-1')).toBeDefined()
  })

  it('skips providers that do not support the kind, and tries the next on not-found', async () => {
    const r = await lookupProduct('75192', {
      providers: [fake('bricklink', { status: 'not-found' }, []), fake('bricklink', { status: 'not-found' }), fake('brickset', found(dims))],
      cache: emptyCache(),
    })
    expect(r.outcome).toMatchObject({ status: 'found', product: { source: 'brickset' } })
  })

  it('reports no-dimensions when only a name is known, and does not cache it', async () => {
    const r = await lookupProduct('75192', { providers: [fake('brickset', found(undefined))], cache: emptyCache() })
    expect(r.outcome).toMatchObject({ status: 'no-dimensions', name: 'Millennium Falcon' })
    expect(r.cache).toEqual(emptyCache())
  })

  it('treats unusable dimensions as missing', async () => {
    const r = await lookupProduct('75192', { providers: [fake('brickset', found({ lengthMm: 0, widthMm: 5, heightMm: 5 }))], cache: emptyCache() })
    expect(r.outcome.status).toBe('no-dimensions')
  })

  it('reports not-found, listing who was asked', async () => {
    const r = await lookupProduct('75192', { providers: [fake('brickset', { status: 'not-found' })], cache: emptyCache() })
    expect(r.outcome).toMatchObject({ status: 'not-found', searched: ['brickset'] })
  })

  it('reports not-found when no provider is configured at all', async () => {
    const r = await lookupProduct('75192', { providers: [], cache: emptyCache() })
    expect(r.outcome).toMatchObject({ status: 'not-found', searched: [] })
  })

  it('turns thrown errors and rate limits into unavailable instead of throwing', async () => {
    const r = await lookupProduct('75192', {
      providers: [fake('brickset', new Error('network down')), fake('bricklink', { status: 'rate-limited' })],
      cache: emptyCache(),
    })
    expect(r.outcome.status).toBe('unavailable')
    expect((r.outcome as { messages: string[] }).messages.join()).toMatch(/network down.*daily limit/)
  })

  it('still finds it if one provider fails and another succeeds', async () => {
    const r = await lookupProduct('75192', { providers: [fake('brickset', new Error('x')), fake('bricklink', found(dims))], cache: emptyCache() })
    expect(r.outcome.status).toBe('found')
  })
})

describe('mappers', () => {
  it('maps Brickset packaging dimensions, not model dimensions', () => {
    const r = bricksetSetToResult({
      name: 'Millennium Falcon', number: '75192', numberVariant: 1,
      dimensions: { height: 20, width: 57.7, depth: 47.6, weight: 4 },
      modelDimensions: { dimension1: 1, dimension2: 2, dimension3: 3 },
    })
    expect(r).toMatchObject({ status: 'found', name: 'Millennium Falcon (75192-1)', confidence: 'medium' })
    const d = (r as { dims: Dimensions }).dims
    expect([d.lengthMm, d.widthMm, d.heightMm].sort((a, b) => a - b)).toEqual([200, 476, 577])
  })

  it('honors the assumed unit for Brickset', () => {
    const r = bricksetSetToResult({ name: 'X', dimensions: { height: 1, width: 2, depth: 3 } }, 'in')
    expect((r as { dims: Dimensions }).dims.heightMm).toBeCloseTo(25.4)
  })

  it('returns a name without dimensions when Brickset has none', () => {
    expect(bricksetSetToResult({ name: 'X', dimensions: { height: 0, width: 2, depth: 3 } })).toEqual({ status: 'found', name: 'X', confidence: 'medium' })
    expect(bricksetSetToResult({ name: 'X' })).toMatchObject({ status: 'found' })
    expect(bricksetSetToResult(null)).toEqual({ status: 'not-found' })
  })
})

describe('real Brickset response (75192-1, captured 2026-12-22)', () => {
  // Trimmed from a real getSets response. Box size is `dimensions`; `modelDimensions` is the built model.
  const set = {
    setID: 26725,
    number: '75192',
    numberVariant: 1,
    name: 'Millennium Falcon',
    packagingType: 'Box',
    dimensions: { height: 46.0, width: 53.3, depth: 38.5 },
    modelDimensions: { dimension1: 21.0, dimension2: 84.0, dimension3: 56.0 },
  }

  it('maps the box size and ignores the built-model size', () => {
    const r = bricksetSetToResult(set) as { status: string; name: string; dims: Dimensions }
    expect(r.status).toBe('found')
    expect(r.name).toBe('Millennium Falcon (75192-1)')
    expect([r.dims.lengthMm, r.dims.widthMm, r.dims.heightMm].map((v) => Math.round(v)).sort()).toEqual([385, 460, 533])
  })
})

describe('createBricksetProvider', () => {
  const reply = (body: unknown, status = 200) => (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as unknown as typeof fetch
  const key = { kind: 'lego', setNumber: '75192-1', cacheKey: 'lego:75192-1' } as const
  const set = { name: 'Millennium Falcon', number: '75192', numberVariant: 1, dimensions: { height: 46, width: 53.3, depth: 38.5 } }
  const make = (f: typeof fetch, k = '') => createBricksetProvider(() => k, f)

  it('supports LEGO set numbers', () => {
    expect(make(reply({})).supports('lego')).toBe(true)
  })

  it('posts JSON to the app server, not to Brickset, and maps the result', async () => {
    let seen: { url: string; init: RequestInit } | undefined
    const f = (async (url: string, init: RequestInit) => {
      seen = { url, init }
      return new Response(JSON.stringify({ status: 'success', matches: 1, sets: [set] }))
    }) as unknown as typeof fetch
    const r = await make(f).lookup(key)
    expect(r).toMatchObject({ status: 'found', name: 'Millennium Falcon (75192-1)', confidence: 'medium' })
    expect(seen!.url).toBe('/api/brickset/getSets')
    expect(JSON.parse(seen!.init.body as string)).toEqual({ setNumber: '75192-1' })
  })

  it('sends a key typed into the page only when there is one', async () => {
    let body = ''
    const f = (async (_u: string, init: RequestInit) => { body = init.body as string; return new Response('{}') }) as unknown as typeof fetch
    await make(f, ' MYKEY ').lookup(key)
    expect(JSON.parse(body)).toEqual({ setNumber: '75192-1', apiKey: 'MYKEY' })
  })

  it('maps no matches to not-found', async () => {
    expect(await make(reply({ status: 'success', matches: 0, sets: [] })).lookup(key)).toEqual({ status: 'not-found' })
  })

  it('classifies missing key, limit, rejected key, http and network failures', async () => {
    expect(await make(reply({ status: 'error', message: 'No Brickset API key: set it' }, 401)).lookup(key)).toMatchObject({ status: 'unavailable', message: expect.stringMatching(/No Brickset API key/) })
    expect(await make(reply({ status: 'error', message: 'API limit exceeded' })).lookup(key)).toMatchObject({ status: 'rate-limited' })
    expect(await make(reply({ status: 'error', message: 'Invalid key' })).lookup(key)).toMatchObject({ status: 'unavailable', message: expect.stringMatching(/rejected the API key/) })
    expect(await make(reply({ status: 'error', message: 'Something else' })).lookup(key)).toMatchObject({ message: 'Something else' })
    expect(await make(reply('<html>blocked', 403)).lookup(key)).toMatchObject({ message: expect.stringMatching(/403/) })
    expect(await make(reply('Not found', 404)).lookup(key)).toMatchObject({ message: expect.stringMatching(/npm run dev/) })
    expect(await make(reply('boom', 500)).lookup(key)).toMatchObject({ message: expect.stringMatching(/HTTP 500/) })
    expect(await make(reply('<html>')).lookup(key)).toMatchObject({ message: expect.stringMatching(/not JSON/) })
    const down = (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch
    expect(await make(down).lookup(key)).toMatchObject({ status: 'unavailable', message: expect.stringMatching(/could not reach the app server/) })
  })

  it('flows through lookupProduct: caches the first answer and skips the network the second time', async () => {
    let calls = 0
    const f = (async () => { calls++; return new Response(JSON.stringify({ status: 'success', matches: 1, sets: [set] })) }) as unknown as typeof fetch
    const providers = [make(f)]
    const first = await lookupProduct('75192', { providers, cache: emptyCache() })
    expect(first.outcome).toMatchObject({ status: 'found', fromCache: false })
    const second = await lookupProduct('75192-1', { providers, cache: first.cache })
    expect(second.outcome).toMatchObject({ status: 'found', fromCache: true })
    expect(calls).toBe(1)
  })
})
