import { describe, expect, it } from 'vitest'
import { emptyCache } from './cache'
import { parseLookupInput, validCheckDigit } from './codes'
import { lookupProduct } from './lookup'
import { parseDimensionText, upcItemToResult } from './mappers'
import { createUpcitemdbProvider, UPCITEMDB_PROXY_URL } from './upcitemdb'
import type { LookupKey } from './types'

const inch = 25.4

describe('barcode input', () => {
  it('reads UPC-A, EAN-13, EAN-8 and GTIN-14, with the spaces printed under the bars', () => {
    expect(parseLookupInput('673419266635')).toMatchObject({ ok: true, key: { kind: 'barcode', code: '673419266635' } })
    expect(parseLookupInput(' 6 73419 26663 5 ')).toMatchObject({ ok: true, key: { kind: 'barcode', code: '673419266635' } })
    expect(parseLookupInput('4002293401102')).toMatchObject({ ok: true, key: { kind: 'barcode' } })
    expect(parseLookupInput('96385074')).toMatchObject({ ok: true, key: { kind: 'barcode' } }) // EAN-8
    expect(parseLookupInput('00673419266635')).toMatchObject({ ok: true, key: { kind: 'barcode' } }) // GTIN-14
  })

  it('gives one cache key for the same product typed as UPC-A or EAN-13', () => {
    const a = parseLookupInput('673419266635')
    const b = parseLookupInput('0673419266635')
    expect(a.ok && b.ok && a.key.cacheKey === b.key.cacheKey).toBe(true)
    expect(a.ok && a.key.cacheKey).toBe('gtin:00673419266635')
  })

  it('catches a mistyped digit with the check digit', () => {
    expect(validCheckDigit('673419266635')).toBe(true)
    expect(validCheckDigit('673419266636')).toBe(false)
    const r = parseLookupInput('673419266636')
    expect(r).toMatchObject({ ok: false })
    expect((r as { message: string }).message).toMatch(/typo/)
  })

  it('keeps LEGO set numbers as set numbers, and rejects lengths that are neither', () => {
    expect(parseLookupInput('75192')).toMatchObject({ ok: true, key: { kind: 'lego' } })
    expect(parseLookupInput('1234567')).toMatchObject({ ok: true, key: { kind: 'lego' } })
    for (const bad of ['123456789', '12345678901', '123456789012345'])
      expect(parseLookupInput(bad), bad).toMatchObject({ ok: false })
  })
})

describe('parseDimensionText', () => {
  it('reads three numbers in one unit, however they are spaced', () => {
    expect(parseDimensionText('8 X 1X 1 inches')).toEqual({ lengthMm: 8 * inch, widthMm: inch, heightMm: inch })
    expect(parseDimensionText('7.5 X 5 X 2 inches')).toEqual({ lengthMm: 7.5 * inch, widthMm: 5 * inch, heightMm: 2 * inch })
    expect(parseDimensionText('20 x 15 x 5 cm')).toEqual({ lengthMm: 200, widthMm: 150, heightMm: 50 })
    expect(parseDimensionText('120 × 80 × 40 mm')).toEqual({ lengthMm: 120, widthMm: 80, heightMm: 40 })
    expect(parseDimensionText('10 in x 4 in x 2 in')).toEqual({ lengthMm: 10 * inch, widthMm: 4 * inch, heightMm: 2 * inch })
  })

  it('gives nothing rather than a guess when it is unclear', () => {
    for (const unclear of ['', '8 X 1 X 1', '8 X 1 inches', '8 x 1 x 1 x 2 inches', '8 in x 20 cm x 1 in', '0 x 1 x 1 in', 'Medium', undefined, 12])
      expect(parseDimensionText(unclear), String(unclear)).toBeUndefined()
  })
})

// Items as UPCitemdb's free lookup returned them on 2026-12-23 (trimmed to the fields used).
const wusthof = { ean: '4002293401102', title: 'Wusthof Gourmet 3-Inch Serrated Paring Knife', dimension: '8 X 1X 1 inches', weight: '0.1 Pounds' }
const legoNoSize = { ean: '0673419266635', upc: '673419266635', title: 'LEGO Star Wars™ Elite TIE Fighter Pilot 75526 (94 Pieces)', dimension: '', weight: '4.25 lbs' }

describe('upcItemToResult', () => {
  it('maps the title and size, at low confidence', () => {
    expect(upcItemToResult(wusthof)).toEqual({
      status: 'found',
      name: 'Wusthof Gourmet 3-Inch Serrated Paring Knife',
      dims: { lengthMm: 8 * inch, widthMm: inch, heightMm: inch },
      confidence: 'low',
    })
  })
  it('returns the name alone when there is no usable size', () => {
    expect(upcItemToResult(legoNoSize)).toEqual({ status: 'found', name: legoNoSize.title, confidence: 'low' })
  })
  it('treats an item without a title as not found', () => {
    expect(upcItemToResult({ dimension: '1 x 1 x 1 in' })).toEqual({ status: 'not-found' })
    expect(upcItemToResult(null)).toEqual({ status: 'not-found' })
  })
})

describe('createUpcitemdbProvider', () => {
  const barcode = (code: string) => (parseLookupInput(code) as { key: LookupKey }).key
  const reply = (body: unknown, status = 200) => {
    const calls: { url: string; init: RequestInit }[] = []
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
    }) as unknown as typeof fetch
    return { calls, provider: createUpcitemdbProvider(fetchImpl) }
  }

  it('answers barcodes only', () => {
    const p = createUpcitemdbProvider()
    expect(p.supports('barcode')).toBe(true)
    expect(p.supports('lego')).toBe(false)
  })

  it('posts the barcode to the app server, not to UPCitemdb, and maps the first item', async () => {
    const r = reply({ code: 'OK', total: 1, offset: 0, items: [wusthof] })
    const out = await r.provider.lookup(barcode('4002293401102'))
    expect(r.calls[0]!.url).toBe(UPCITEMDB_PROXY_URL)
    expect(JSON.parse(r.calls[0]!.init.body as string)).toEqual({ code: '4002293401102' })
    expect(out).toMatchObject({ status: 'found', confidence: 'low' })
  })

  it('classifies not found, limits, other errors and a missing server', async () => {
    const code = barcode('4002293401102')
    expect(await reply({ code: 'OK', total: 0, items: [] }).provider.lookup(code)).toEqual({ status: 'not-found' })
    expect(await reply({ code: 'NOT_FOUND', message: 'x' }, 404).provider.lookup(code)).toEqual({ status: 'not-found' })
    expect(await reply({ code: 'EXCEED_LIMIT' }, 429).provider.lookup(code)).toMatchObject({ status: 'rate-limited', message: expect.stringMatching(/daily/) })
    expect(await reply({ code: 'TOO_FAST' }, 429).provider.lookup(code)).toMatchObject({ status: 'rate-limited', message: expect.stringMatching(/minute/) })
    expect(await reply({ code: 'SERVER_ERR', message: 'oops' }, 500).provider.lookup(code)).toEqual({ status: 'unavailable', message: 'UPCitemdb: oops' })
    expect(await reply('<html>', 404).provider.lookup(code)).toMatchObject({ status: 'unavailable', message: expect.stringMatching(/npm run dev/) })
    const down = createUpcitemdbProvider((async () => { throw new Error('offline') }) as unknown as typeof fetch)
    expect(await down.lookup(code)).toMatchObject({ status: 'unavailable' })
  })

  it('flows through lookupProduct: Brickset is not asked, and a size is cached', async () => {
    const r = reply({ code: 'OK', total: 1, items: [wusthof] })
    let bricksetAsked = false
    const brickset = { id: 'brickset' as const, supports: (k: string) => k === 'lego', lookup: async () => ((bricksetAsked = true), { status: 'not-found' as const }) }
    const first = await lookupProduct('4002293401102', { providers: [brickset, r.provider], cache: emptyCache() })
    expect(bricksetAsked).toBe(false)
    expect(first.outcome).toMatchObject({ status: 'found', product: { source: 'upcitemdb', confidence: 'low', key: 'gtin:04002293401102' } })
    const again = await lookupProduct('4002293401102', { providers: [r.provider], cache: first.cache })
    expect(again.outcome).toMatchObject({ status: 'found', fromCache: true })
    expect(r.calls).toHaveLength(1)
  })

  it('reports a product with no size as no-dimensions, so the user types it in', async () => {
    const r = reply({ code: 'OK', total: 1, items: [legoNoSize] })
    const out = await lookupProduct('673419266635', { providers: [r.provider], cache: emptyCache() })
    expect(out.outcome).toMatchObject({ status: 'no-dimensions', name: legoNoSize.title })
  })
})
