import { describe, expect, it } from 'vitest'
import { defaultOccasions, defaultState, emptyWeigh } from './model'
import { loadState, parseState, saveState, serializeState, STORAGE_KEY } from './storage'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('storage', () => {
  it('round-trips state', () => {
    const s = defaultState()
    s.gifts[0]!.giftee = 'Grandma'
    s.session = { giftIds: [s.gifts[0]!.id], occasion: 'christmas', paperId: s.papers[0]!.id }
    s.papers.push({ id: 'p2', name: 'Scrap', kind: 'sheet', occasion: 'christmas', width: 10, length: 12, weigh: { sampleWidthMm: 200, sampleLengthMm: 300, sampleGrams: 4.8, coreGrams: 95 } })
    expect(parseState(serializeState(s))).toEqual(s)
  })

  it('returns null for empty, corrupt or wrong-version data', () => {
    expect(parseState(null)).toBeNull()
    expect(parseState('')).toBeNull()
    expect(parseState('{not json')).toBeNull()
    expect(parseState('[]')).toBeNull()
    expect(parseState('{"version":2}')).toBeNull()
  })

  it('repairs bad fields instead of trusting them', () => {
    const s = parseState(
      JSON.stringify({
        version: 1,
        unit: 'furlongs',
        seam: 'lots',
        papers: [{ id: 'a', name: 5, width: '30', length: 100, kind: 'weird' }, 'junk'],
        gifts: [{ name: 'X', l: 1, w: 2, h: null, qty: NaN, giftee: 7 }],
      }),
    )!
    expect(s.unit).toBe('in')
    expect(s.seam).toBeNull()
    expect(s.papers).toEqual([
      { id: 'a', name: '', kind: 'roll', occasion: '', width: null, length: 100, weigh: emptyWeigh() },
    ])
    expect(s.gifts[0]).toMatchObject({ name: 'X', l: 1, w: 2, h: null, giftee: '' })
  })

  it('keeps valid weighing notes and drops invalid ones', () => {
    const s = parseState(
      JSON.stringify({
        version: 1,
        gifts: [],
        papers: [
          { id: 'a', kind: 'roll', weigh: { sampleWidthMm: 200, sampleLengthMm: -3, sampleGrams: '4.8', coreGrams: 0 } },
          { id: 'b', kind: 'roll', weigh: 'junk' },
          { id: 'c', kind: 'roll' },
        ],
      }),
    )!
    expect(s.papers[0]!.weigh).toEqual({ sampleWidthMm: 200, sampleLengthMm: null, sampleGrams: null, coreGrams: 0 })
    expect(s.papers[1]!.weigh).toEqual(emptyWeigh())
    expect(s.papers[2]!.weigh).toEqual(emptyWeigh())
  })

  it('rejects duplicate paper ids', () => {
    const p = { id: 'a', name: 'x', kind: 'roll', width: 1, length: 1 }
    expect(parseState(JSON.stringify({ version: 1, papers: [p, p], gifts: [] }))).toBeNull()
  })

  it('loads defaults when nothing is stored or storage throws', () => {
    expect(loadState(memory())).toEqual(expect.objectContaining({ version: 1, unit: 'in' }))
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(loadState(broken).version).toBe(1)
    expect(saveState(defaultState(), broken)).toBe(false)
  })

  it('saves and reloads through a store', () => {
    const store = memory()
    const s = defaultState()
    s.unit = 'cm'
    expect(saveState(s, store)).toBe(true)
    expect(store.m.has(STORAGE_KEY)).toBe(true)
    expect(loadState(store).unit).toBe('cm')
  })
})

describe('session', () => {
  const saved = (session: unknown) =>
    parseState(
      JSON.stringify({
        version: 1,
        papers: [{ id: 'p', kind: 'roll' }],
        gifts: [{ id: 'g1' }, { id: 'g2' }],
        session,
      }),
    )!.session

  it('keeps what still exists and drops the rest', () => {
    expect(saved({ giftIds: ['g2', 'gone', 'g2', 4], occasion: 'birthday', paperId: 'p' })).toEqual({ giftIds: ['g2'], occasion: 'birthday', paperId: 'p' })
    expect(saved({ giftIds: [], occasion: 'easter', paperId: 'gone' })).toEqual({ giftIds: [], occasion: '', paperId: '' })
    expect(saved({ occasion: 'any' }).occasion).toBe('any')
  })

  it('starts empty when nothing was saved, and ignores an old paper restriction on gifts', () => {
    expect(saved(undefined)).toEqual({ giftIds: [], occasion: '', paperId: '' })
    const s = parseState(JSON.stringify({ version: 1, papers: [], gifts: [{ id: 'g', allowed: ['p'] }] }))!
    expect(s.gifts[0]).not.toHaveProperty('allowed')
  })
})

describe('paper occasions', () => {
  it('keeps a known occasion and leaves anything else unfiled', () => {
    const s = parseState(
      JSON.stringify({
        version: 1,
        gifts: [],
        papers: [
          { id: 'a', kind: 'roll', occasion: 'birthday' },
          { id: 'b', kind: 'roll', occasion: 'easter' },
          { id: 'c', kind: 'roll' },
        ],
      }),
    )!
    expect(s.papers.map((p) => p.occasion)).toEqual(['birthday', '', ''])
  })

  it('reads papers saved under the old name, category', () => {
    const s = parseState(JSON.stringify({ version: 1, gifts: [], papers: [{ id: 'a', kind: 'roll', category: 'christmas' }] }))!
    expect(s.papers[0]!.occasion).toBe('christmas')
  })

  it('starts with the default occasions when none were saved', () => {
    expect(parseState(JSON.stringify({ version: 1, gifts: [], papers: [] }))!.occasions).toEqual(defaultOccasions())
  })

  it('keeps the user\'s own list, including an empty one, and drops malformed or repeated entries', () => {
    const s = parseState(
      JSON.stringify({
        version: 1,
        gifts: [],
        papers: [
          { id: 'a', kind: 'roll', occasion: 'x1' },
          { id: 'b', kind: 'roll', occasion: 'christmas' },
        ],
        occasions: [{ id: 'x1', name: 'Easter' }, { id: 'x1', name: 'Again' }, { id: '', name: 'No id' }, 'junk', { id: 'x2' }],
      }),
    )!
    expect(s.occasions).toEqual([{ id: 'x1', name: 'Easter' }, { id: 'x2', name: '' }])
    // A paper pointing at an occasion that is not in the list is left unfiled.
    expect(s.papers.map((p) => p.occasion)).toEqual(['x1', ''])
    expect(parseState(JSON.stringify({ version: 1, gifts: [], papers: [], occasions: [] }))!.occasions).toEqual([])
  })
})

describe('gifts saved with a quantity', () => {
  it('become one row per gift, and stay picked in the session', () => {
    const s = parseState(
      JSON.stringify({
        version: 1,
        papers: [],
        gifts: [
          { id: 'g', name: 'Socks', l: 5, w: 4, h: 1, qty: 3, giftee: 'Sam' },
          { id: 'h', name: 'Mug', qty: 1 },
          { id: 'j', name: 'Odd', qty: 2.5 },
        ],
        session: { giftIds: ['g'] },
      }),
    )!
    expect(s.gifts.map((g) => g.name)).toEqual(['Socks', 'Socks', 'Socks', 'Mug', 'Odd'])
    expect(s.gifts[0]!.id).toBe('g')
    expect(new Set(s.gifts.map((g) => g.id)).size).toBe(5)
    expect(s.gifts.slice(0, 3).every((g) => g.giftee === 'Sam' && g.l === 5)).toBe(true)
    expect(s.gifts[0]).not.toHaveProperty('qty')
    expect(s.session.giftIds).toEqual(s.gifts.slice(0, 3).map((g) => g.id))
  })
})
