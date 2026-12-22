import { describe, expect, it } from 'vitest'
import { defaultState } from './model'
import { loadState, parseState, saveState, serializeState, STORAGE_KEY } from './storage'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('storage', () => {
  it('round-trips state', () => {
    const s = defaultState()
    s.gifts[0]!.allowed = [s.papers[0]!.id]
    s.papers.push({ id: 'p2', name: 'Scrap', kind: 'sheet', pattern: 'stars', directional: true, width: 10, length: 12 })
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
        gifts: [{ name: 'X', l: 1, w: 2, h: null, qty: NaN, allowed: ['a', 'gone', 7] }],
      }),
    )!
    expect(s.unit).toBe('in')
    expect(s.seam).toBeNull()
    expect(s.papers).toEqual([
      { id: 'a', name: '', kind: 'roll', pattern: '', directional: false, width: null, length: 100 },
    ])
    expect(s.gifts[0]).toMatchObject({ name: 'X', l: 1, w: 2, h: null, qty: null, allowed: ['a'] })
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
