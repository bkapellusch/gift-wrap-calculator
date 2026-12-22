import { describe, expect, it } from 'vitest'
import {
  enumerateSheetOptions,
  minimumPaperAreaMm2,
  placeOptions,
  sheetFor,
  smallestSheet,
} from './sheet'
import type { Allowances, Box } from './types'
import { toMm } from './units'

// Round numbers in inches: 1" seam, 0.5" end margin.
const allow: Allowances = { seamOverlapMm: toMm(1, 'in'), endMarginMm: toMm(0.5, 'in') }
const inBox = (l: number, w: number, h: number): Box => ({
  lengthMm: toMm(l, 'in'),
  widthMm: toMm(w, 'in'),
  heightMm: toMm(h, 'in'),
})
const inches = (mm: number) => mm / 25.4

describe('sheetFor', () => {
  it('applies the around and along formulas', () => {
    // A=12, B=8, C=4: around = 2*(8+4)+1 = 25; along = 12 + 2*(2+0.5) = 17
    const s = sheetFor(toMm(12, 'in'), toMm(8, 'in'), toMm(4, 'in'), allow)
    expect(inches(s.aroundMm)).toBeCloseTo(25)
    expect(inches(s.alongMm)).toBeCloseTo(17)
  })

  it('rejects non-positive or non-finite dimensions', () => {
    expect(() => sheetFor(0, 10, 10)).toThrow(RangeError)
    expect(() => sheetFor(10, -1, 10)).toThrow(RangeError)
    expect(() => sheetFor(10, 10, NaN)).toThrow(RangeError)
  })
})

describe('enumerateSheetOptions', () => {
  it('yields six distinct options for a box with three different dimensions', () => {
    expect(enumerateSheetOptions(inBox(12, 8, 4), allow)).toHaveLength(6)
  })

  it('collapses duplicates for a cube', () => {
    expect(enumerateSheetOptions(inBox(6, 6, 6), allow)).toHaveLength(1)
  })

  it('yields three options when two dimensions match', () => {
    expect(enumerateSheetOptions(inBox(10, 10, 4), allow)).toHaveLength(3)
  })

  it('picks the smallest sheet for 12x8x4 as 25 x 17 in', () => {
    const s = smallestSheet(inBox(12, 8, 4), allow)
    expect(inches(s.aroundMm)).toBeCloseTo(25)
    expect(inches(s.alongMm)).toBeCloseTo(17)
  })

  it('does not depend on the order the dimensions are entered', () => {
    const a = smallestSheet(inBox(12, 8, 4), allow)
    const b = smallestSheet(inBox(4, 12, 8), allow)
    expect(b.aroundMm).toBeCloseTo(a.aroundMm)
    expect(b.alongMm).toBeCloseTo(a.alongMm)
  })
})

describe('placeOptions', () => {
  const options = enumerateSheetOptions(inBox(12, 8, 4), allow)

  it('doubles the placements when rotation is allowed', () => {
    expect(placeOptions(options, true)).toHaveLength(options.length * 2)
  })

  it('keeps "around" across the roll when rotation is not allowed', () => {
    const placed = placeOptions(options, false)
    expect(placed).toHaveLength(options.length)
    for (const p of placed) {
      expect(p.rotated).toBe(false)
      expect(p.widthMm).toBeCloseTo(p.option.aroundMm)
    }
  })

  it('does not duplicate a square sheet', () => {
    const zero = { seamOverlapMm: 0, endMarginMm: 0 }
    const s = sheetFor(8, 2, 2, zero) // around 8, along 10: not square
    const sq = sheetFor(10, 2, 2, zero)
    expect(placeOptions([s], true)).toHaveLength(2)
    const square = { ...sq, alongMm: sq.aroundMm }
    expect(placeOptions([square], true)).toHaveLength(1)
  })
})

describe('minimumPaperAreaMm2', () => {
  it('multiplies by quantity and sums across gifts', () => {
    const gifts = [
      { name: 'Book', box: inBox(12, 8, 4), quantity: 3 },
      { name: 'Cube', box: inBox(6, 6, 6), quantity: 2 },
    ]
    // Book: 25*17 = 425 in² x3 = 1275. Cube: around 2*12+1 = 25, along 6+2*3.5 = 13 -> 325 x2 = 650.
    expect(minimumPaperAreaMm2(gifts, allow) / 25.4 ** 2).toBeCloseTo(1925)
  })

  it('is zero for an empty list or zero quantity', () => {
    expect(minimumPaperAreaMm2([], allow)).toBe(0)
    expect(minimumPaperAreaMm2([{ name: 'x', box: inBox(1, 1, 1), quantity: 0 }], allow)).toBe(0)
  })

  it('rejects invalid quantities', () => {
    expect(() =>
      minimumPaperAreaMm2([{ name: 'x', box: inBox(1, 1, 1), quantity: 1.5 }], allow),
    ).toThrow(RangeError)
  })
})
