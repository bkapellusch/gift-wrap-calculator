import { describe, expect, it } from 'vitest'
import { baselineLayout, validateLayout } from './layout'
import { isBetter, optimize } from './optimizer'
import type { Allowances, Gift, Roll } from './types'
import { toMm } from './units'

const allow: Allowances = { seamOverlapMm: toMm(1, 'in'), endMarginMm: toMm(0.5, 'in') }
const gift = (name: string, l: number, w: number, h: number, quantity = 1): Gift => ({
  name,
  quantity,
  box: { lengthMm: toMm(l, 'in'), widthMm: toMm(w, 'in'), heightMm: toMm(h, 'in') },
})
const roll = (id: string, widthIn: number, lengthIn: number): Roll => ({
  id,
  name: id,
  widthMm: toMm(widthIn, 'in'),
  lengthMm: toMm(lengthIn, 'in'),
})
const inches = (mm: number) => mm / 25.4

describe('optimize', () => {
  it('packs two sheets side by side where the baseline stacks them', () => {
    const gifts = [gift('Book', 12, 8, 4, 2)] // 25 x 17 each
    const rolls = [roll('r', 60, 300)]
    const base = baselineLayout(gifts, rolls, allow, true)
    const opt = optimize(gifts, rolls, allow, true)
    expect(inches(base.rolls[0]!.usedLengthMm)).toBeCloseTo(26) // 2 x 13 in, using the 33 x 13 orientation
    expect(inches(opt.rolls[0]!.usedLengthMm)).toBeCloseTo(17)
    expect(validateLayout(opt, gifts, allow, true)).toEqual([])
  })

  it('mixes orientations across the whole list', () => {
    const gifts = [gift('Book', 12, 8, 4, 3), gift('Cube', 6, 6, 6, 2), gift('Flat', 20, 14, 2, 1)]
    const rolls = [roll('r', 40, 200)]
    const opt = optimize(gifts, rolls, allow, true)
    expect(opt.unplaced).toEqual([])
    expect(validateLayout(opt, gifts, allow, true)).toEqual([])
    expect(opt.sheetAreaMm2).toBeLessThanOrEqual(opt.consumedAreaMm2)
  })

  it('reports gifts that are too wide for every roll', () => {
    const gifts = [gift('Huge', 60, 40, 30)]
    const opt = optimize(gifts, [roll('r', 20, 600)], allow, true)
    expect(opt.unplaced).toEqual([{ giftIndex: 0, count: 1, reason: 'no-roll-wide-enough' }])
    expect(validateLayout(opt, gifts, allow, true)).toEqual([])
  })

  it('reports out-of-paper and still wraps as many as fit', () => {
    const gifts = [gift('Book', 12, 8, 4, 5)]
    const opt = optimize(gifts, [roll('r', 30, 40)], allow, true)
    expect(opt.rolls[0]!.placements.length).toBe(2)
    expect(opt.unplaced).toEqual([{ giftIndex: 0, count: 3, reason: 'out-of-paper' }])
    expect(validateLayout(opt, gifts, allow, true)).toEqual([])
  })

  it('never rotates when rotation is disallowed', () => {
    const gifts = [gift('Book', 12, 8, 4, 4)]
    const opt = optimize(gifts, [roll('r', 60, 300)], allow, false)
    expect(opt.rolls[0]!.placements.every((p) => !p.placed.rotated)).toBe(true)
    expect(validateLayout(opt, gifts, allow, false)).toEqual([])
  })

  it('is deterministic', () => {
    const gifts = [gift('A', 10, 7, 3, 3), gift('B', 5, 5, 5, 4)]
    const rolls = [roll('r', 36, 200)]
    expect(optimize(gifts, rolls, allow)).toEqual(optimize(gifts, rolls, allow))
  })

  it('handles no rolls', () => {
    const gifts = [gift('Book', 12, 8, 4, 2)]
    const opt = optimize(gifts, [], allow)
    expect(opt.unplaced).toEqual([{ giftIndex: 0, count: 2, reason: 'no-roll-wide-enough' }])
  })

  it('is always valid and never worse than the baseline on random inputs', () => {
    let seed = 12345
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32)
    const between = (a: number, b: number) => a + rnd() * (b - a)
    let strictlyBetter = 0
    for (let n = 0; n < 150; n++) {
      const gifts = Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, i) =>
        gift(`g${i}`, between(2, 24), between(2, 18), between(1, 10), 1 + Math.floor(rnd() * 4)),
      )
      const rolls = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, i) =>
        roll(`r${i}`, between(14, 48), between(20, 200)),
      )
      const rotation = rnd() < 0.7
      const opt = optimize(gifts, rolls, allow, rotation)
      const base = baselineLayout(gifts, rolls, allow, rotation)
      expect(validateLayout(opt, gifts, allow, rotation), `case ${n}`).toEqual([])
      expect(isBetter(base, opt), `case ${n}: baseline beat optimizer`).toBe(false)
      if (isBetter(opt, base)) strictlyBetter++
    }
    expect(strictlyBetter).toBeGreaterThan(20)
  })
})

describe('validateLayout', () => {
  const gifts = [gift('Book', 12, 8, 4, 2)]
  const rolls = [roll('r', 60, 300)]
  const good = () => structuredClone(optimize(gifts, rolls, allow))

  it('accepts a valid layout', () => {
    expect(validateLayout(good(), gifts, allow, true)).toEqual([])
  })

  it('detects overlaps', () => {
    const l = good()
    const [a, b] = l.rolls[0]!.placements
    b!.xMm = a!.xMm
    b!.yMm = a!.yMm
    expect(validateLayout(l, gifts, allow, true).join()).toMatch(/overlaps/)
  })

  it('detects sheets beyond the roll edge', () => {
    const l = good()
    l.rolls[0]!.placements[0]!.xMm = toMm(50, 'in')
    expect(validateLayout(l, gifts, allow, true).join()).toMatch(/beyond the roll/)
  })

  it('detects a sheet that is not a valid wrap', () => {
    const l = good()
    l.rolls[0]!.placements[0]!.placed.widthMm -= 10
    expect(validateLayout(l, gifts, allow, true).join()).toMatch(/not a valid wrap/)
  })

  it('detects a missing gift', () => {
    const l = good()
    l.rolls[0]!.placements.pop()
    expect(validateLayout(l, gifts, allow, true).join()).toMatch(/does not equal quantity/)
  })

  it('detects rotation when it is not allowed', () => {
    const g = [gift('Book', 12, 8, 4, 1)]
    const l = optimize(g, [roll('r', 17, 100)], allow, true) // forced to rotate
    expect(l.rolls[0]!.placements[0]!.placed.rotated).toBe(true)
    expect(validateLayout(l, g, allow, false).join()).toMatch(/not a valid wrap/)
  })
})
