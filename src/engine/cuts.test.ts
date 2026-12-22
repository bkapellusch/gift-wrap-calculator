import { describe, expect, it } from 'vitest'
import { shelvesOf } from './cuts'
import { optimize } from './optimizer'
import type { Allowances, Gift, Roll } from './types'
import { toMm } from './units'

const allow: Allowances = { seamOverlapMm: toMm(1, 'in'), endMarginMm: toMm(0.5, 'in') }
const gift = (name: string, l: number, w: number, h: number, quantity = 1): Gift => ({
  name,
  quantity,
  box: { lengthMm: toMm(l, 'in'), widthMm: toMm(w, 'in'), heightMm: toMm(h, 'in') },
})
const roll: Roll = { id: 'r', name: 'r', widthMm: toMm(60, 'in'), lengthMm: toMm(300, 'in') }

describe('shelvesOf', () => {
  it('turns a two-sheet strip into one cut across and one cut along', () => {
    const l = optimize([gift('Book', 12, 8, 4, 2)], [roll], allow)
    const shelves = shelvesOf(l.rolls[0]!)
    expect(shelves).toHaveLength(1)
    const s = shelves[0]!
    expect(s.placements).toHaveLength(2)
    expect(s.cutAcrossAtMm / 25.4).toBeCloseTo(17)
    expect(s.cutsAlongAtMm.map((x) => x / 25.4)).toEqual([expect.closeTo(25), expect.closeTo(50)])
  })

  it('covers every placement exactly once and strips tile the used length in order', () => {
    const gifts = [gift('A', 12, 8, 4, 3), gift('B', 6, 6, 6, 2), gift('C', 20, 14, 2)]
    const rl = optimize(gifts, [roll], allow).rolls[0]!
    const shelves = shelvesOf(rl)
    expect(shelves.flatMap((s) => s.placements)).toHaveLength(rl.placements.length)
    let y = 0
    for (const s of shelves) {
      expect(s.yMm).toBeCloseTo(y)
      y = s.cutAcrossAtMm
    }
    expect(y).toBeCloseTo(rl.usedLengthMm)
  })

  it('returns no strips for an empty roll', () => {
    expect(shelvesOf({ roll, placements: [], usedLengthMm: 0 })).toEqual([])
  })
})
