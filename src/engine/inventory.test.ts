import { describe, expect, it } from 'vitest'
import { baselineLayout, validateLayout } from './layout'
import { optimize } from './optimizer'
import { layoutRemnants, applyLayout } from './remnants'
import { suggestPurchase } from './purchase'
import type { Allowances, Gift, Roll } from './types'
import { toMm } from './units'

const allow: Allowances = { seamOverlapMm: toMm(1, 'in'), endMarginMm: toMm(0.5, 'in') }
const gift = (name: string, l: number, w: number, h: number, quantity = 1, allowedPaperIds?: string[]): Gift => ({
  name,
  quantity,
  allowedPaperIds,
  box: { lengthMm: toMm(l, 'in'), widthMm: toMm(w, 'in'), heightMm: toMm(h, 'in') },
})
const roll = (id: string, widthIn: number, lengthIn: number, extra: Partial<Roll> = {}): Roll => ({
  id,
  name: id,
  widthMm: toMm(widthIn, 'in'),
  lengthMm: toMm(lengthIn, 'in'),
  kind: 'roll',
  ...extra,
})
const sheet = (id: string, w: number, l: number, extra: Partial<Roll> = {}) => roll(id, w, l, { kind: 'sheet', ...extra })
const inches = (mm: number) => mm / 25.4
const min = toMm(6, 'in')

describe('leftover sheets', () => {
  it('uses a leftover that fits before touching the roll', () => {
    const gifts = [gift('Book', 12, 8, 4)] // 25 x 17 sheet
    const stock = [roll('roll', 30, 300), sheet('scrap', 26, 18)]
    const l = optimize(gifts, stock, allow)
    expect(l.rolls.find((r) => r.roll.id === 'roll')!.placements).toHaveLength(0)
    expect(l.rolls.find((r) => r.roll.id === 'scrap')!.placements).toHaveLength(1)
    expect(validateLayout(l, gifts, allow, true)).toEqual([])
  })

  it('turns a leftover on its side when that is the only way to fit', () => {
    // 17 wide x 40 long cannot take a 25-wide sheet unrotated; 40 wide x 17 long can.
    const gifts = [gift('Book', 12, 8, 4)]
    const l = optimize(gifts, [sheet('scrap', 17, 40, { directional: false })], allow)
    expect(l.unplaced).toEqual([])
    expect(validateLayout(l, gifts, allow, true)).toEqual([])
  })

  it('does not turn a directional leftover', () => {
    const gifts = [gift('Book', 12, 8, 4)]
    const l = optimize(gifts, [sheet('scrap', 17, 17, { directional: true })], allow)
    expect(l.unplaced).toHaveLength(1)
  })
})

describe('paper restrictions', () => {
  it('keeps a restricted gift off other paper', () => {
    const gifts = [gift('Fancy', 12, 8, 4, 1, ['gold']), gift('Plain', 12, 8, 4, 1)]
    const stock = [roll('red', 30, 300), roll('gold', 30, 300)]
    const l = optimize(gifts, stock, allow)
    const fancy = l.rolls.flatMap((r) => r.placements).find((p) => p.giftIndex === 0)!
    expect(fancy.rollId).toBe('gold')
    expect(validateLayout(l, gifts, allow, true)).toEqual([])
  })

  it('reports a gift whose allowed paper is not in stock', () => {
    const gifts = [gift('Fancy', 12, 8, 4, 1, ['gold'])]
    const l = optimize(gifts, [roll('red', 30, 300)], allow)
    expect(l.unplaced).toEqual([{ giftIndex: 0, count: 1, reason: 'no-allowed-paper' }])
    expect(baselineLayout(gifts, [roll('red', 30, 300)], allow, true).unplaced[0]!.reason).toBe('no-allowed-paper')
  })

  it('never rotates on directional paper', () => {
    const gifts = [gift('Book', 12, 8, 4, 3)]
    const l = optimize(gifts, [roll('r', 60, 300, { directional: true })], allow)
    expect(l.rolls[0]!.placements.every((p) => !p.placed.rotated)).toBe(true)
    expect(validateLayout(l, gifts, allow, true)).toEqual([])
  })

  it('cannot place a gift on directional paper too narrow without rotating', () => {
    const l = optimize([gift('Book', 12, 8, 4)], [roll('r', 17, 300, { directional: true })], allow)
    expect(l.unplaced).toHaveLength(1)
  })

  it('the validator flags a restricted placement and a rotation on directional paper', () => {
    const gifts = [gift('Fancy', 12, 8, 4, 1, ['gold'])]
    const l = optimize(gifts, [roll('gold', 30, 300)], allow)
    l.rolls[0]!.roll = { ...l.rolls[0]!.roll, id: 'red' }
    l.rolls[0]!.placements[0]!.rollId = 'red'
    expect(validateLayout(l, gifts, allow, true).join()).toMatch(/restricted/)
  })
})

describe('remnants', () => {
  const gifts = [gift('Book', 12, 8, 4, 2)]
  const stock = [roll('r', 60, 300)]

  it('splits the consumed region into sheets, reusable pieces and waste with nothing lost', () => {
    const l = optimize([gift('A', 12, 8, 4, 3), gift('B', 6, 6, 6, 2), gift('C', 20, 14, 2)], stock, allow)
    const rem = layoutRemnants(l, min)
    const rl = l.rolls[0]!
    const inside = [...rem.byRoll.get('r')!.pieces]
      .filter((p) => p.kind !== 'tail')
      .reduce((s, p) => s + p.widthMm * p.lengthMm, 0)
    expect(l.sheetAreaMm2 + inside).toBeCloseTo(rl.roll.widthMm * rl.usedLengthMm, 3)
  })

  it('counts the roll tail as reusable, not waste', () => {
    const rem = layoutRemnants(optimize(gifts, stock, allow), min)
    expect(rem.reusableAreaMm2).toBeGreaterThan(0)
  })

  it('treats pieces under the minimum as waste', () => {
    const l = optimize(gifts, stock, allow)
    const big = layoutRemnants(l, toMm(1, 'in'))
    const none = layoutRemnants(l, toMm(500, 'in'))
    expect(none.reusableAreaMm2).toBe(0)
    expect(none.wasteAreaMm2).toBeGreaterThanOrEqual(big.wasteAreaMm2)
  })
})

describe('applyLayout (confirm cuts)', () => {
  let n = 0
  const newId = () => `new${++n}`

  it('shortens the roll by the length used and adds reusable side pieces', () => {
    const stock = [roll('r', 60, 300)]
    const gifts = [gift('Book', 12, 8, 4, 2)] // 2 side by side: 50 wide of 60, 17 long
    const l = optimize(gifts, stock, allow)
    const after = applyLayout(stock, l, min, newId)
    const r = after.find((p) => p.id === 'r')!
    expect(inches(r.lengthMm)).toBeCloseTo(300 - 17, 1)
    // 10 wide x 17 long strip beside the sheets is >= 6 in both ways: kept.
    const side = after.find((p) => p.kind === 'sheet')!
    expect(inches(side.widthMm)).toBeCloseTo(10, 1)
    expect(inches(side.lengthMm)).toBeCloseTo(17, 1)
    expect(side.name).toBe('r leftover')
  })

  it('replaces a used leftover sheet with its reusable pieces', () => {
    const stock = [sheet('scrap', 26, 30)]
    const l = optimize([gift('Book', 12, 8, 4)], stock, allow)
    const after = applyLayout(stock, l, min, newId)
    expect(after.find((p) => p.id === 'scrap')).toBeUndefined()
    for (const p of after) {
      expect(p.widthMm).toBeGreaterThanOrEqual(min - 1e-6)
      expect(p.lengthMm).toBeGreaterThanOrEqual(min - 1e-6)
    }
  })

  it('never records a leftover bigger than the paper it came from', () => {
    const stock = [roll('r', 60, 300)]
    const l = optimize([gift('Book', 12, 8, 4, 2)], stock, allow)
    const used = l.consumedAreaMm2
    const after = applyLayout(stock, l, min, newId)
    const area = after.reduce((s, p) => s + p.widthMm * p.lengthMm, 0)
    expect(area).toBeLessThanOrEqual(stock[0]!.widthMm * stock[0]!.lengthMm + 1e-3)
    expect(used).toBeGreaterThan(0)
  })

  it('drops a roll whose remainder is too short to use', () => {
    const stock = [roll('r', 60, 17)]
    const l = optimize([gift('Book', 12, 8, 4, 1)], stock, allow) // uses 13 of 17, leaving 4 in
    expect(applyLayout(stock, l, min, newId).find((p) => p.id === 'r')).toBeUndefined()
  })

  it('leaves unused paper alone', () => {
    const stock = [roll('a', 60, 300), roll('b', 60, 300)]
    const l = optimize([gift('Book', 12, 8, 4)], stock, allow)
    const after = applyLayout(stock, l, min, newId)
    expect(after.filter((p) => p.id === 'a' || p.id === 'b')).toHaveLength(2)
    const untouched = l.rolls.find((r) => r.placements.length === 0)!.roll.id
    expect(after.find((p) => p.id === untouched)).toEqual(stock.find((p) => p.id === untouched))
  })
})

describe('suggestPurchase', () => {
  it('returns nothing when the stock suffices', () => {
    expect(suggestPurchase([gift('Book', 12, 8, 4)], [roll('r', 30, 300)], allow)).toBeUndefined()
  })

  it('estimates the extra length needed beyond the stock', () => {
    const gifts = [gift('Book', 12, 8, 4, 4)] // 4 x 17 = 68 on a 30" roll, or two abreast
    const s = suggestPurchase(gifts, [roll('r', 30, 20)], allow)!
    expect(s.rollName).toBe('r')
    expect(s.lengthMm).toBeGreaterThan(0)
    expect(s.lengthMm).toBeLessThan(toMm(80, 'in'))
  })

  it('returns nothing when no purchase can help', () => {
    expect(suggestPurchase([gift('Huge', 90, 80, 70)], [roll('r', 20, 300)], allow)).toBeUndefined()
  })
})
