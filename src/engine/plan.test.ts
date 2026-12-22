import { describe, expect, it } from 'vitest'
import { planSequential } from './plan'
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

describe('planSequential', () => {
  it('places a gift on a roll wide enough and tracks length used', () => {
    // 12x8x4 needs 25x17: on a 30" roll, 17" of length (around across the width).
    const plan = planSequential([gift('Book', 12, 8, 4)], [roll('r', 30, 600)], allow)
    expect(plan.unplaced).toEqual([])
    expect(plan.usedLengthMm['r']! / 25.4).toBeCloseTo(17)
  })

  it('rotates the sheet to fit a narrow roll', () => {
    // 17" roll: only the rotated placement (width 17, length 25) fits.
    const plan = planSequential([gift('Book', 12, 8, 4)], [roll('r', 17, 600)], allow)
    expect(plan.assignments[0]!.placed.rotated).toBe(true)
    expect(plan.usedLengthMm['r']! / 25.4).toBeCloseTo(25)
  })

  it('does not rotate when rotation is disallowed', () => {
    const plan = planSequential([gift('Book', 12, 8, 4)], [roll('r', 17, 600)], allow, false)
    expect(plan.unplaced).toEqual([{ giftIndex: 0, count: 1, reason: 'no-roll-wide-enough' }])
  })

  it('reports gifts too big for every roll', () => {
    const plan = planSequential([gift('Huge', 60, 40, 30)], [roll('r', 20, 600)], allow)
    expect(plan.unplaced[0]).toMatchObject({ reason: 'no-roll-wide-enough', count: 1 })
  })

  it('reports out-of-paper when the roll runs short', () => {
    // 3 books x 17" = 51" but the roll has 40".
    const plan = planSequential([gift('Book', 12, 8, 4, 3)], [roll('r', 30, 40)], allow)
    expect(plan.assignments).toHaveLength(2)
    expect(plan.unplaced).toEqual([{ giftIndex: 0, count: 1, reason: 'out-of-paper' }])
  })

  it('spills onto a second roll', () => {
    const plan = planSequential([gift('Book', 12, 8, 4, 3)], [roll('a', 30, 40), roll('b', 30, 40)], allow)
    expect(plan.unplaced).toEqual([])
    expect(plan.usedLengthMm['a']! + plan.usedLengthMm['b']!).toBeCloseTo(toMm(51, 'in'))
  })

  it('reports everything unplaced when there are no rolls', () => {
    const plan = planSequential([gift('Book', 12, 8, 4, 2)], [], allow)
    expect(plan.unplaced[0]).toMatchObject({ count: 2, reason: 'no-roll-wide-enough' })
  })
})
