import { describe, expect, it } from 'vitest'
import { convert, formatLength, fromMm, toMm } from './units'

describe('units', () => {
  it('converts to and from millimetres', () => {
    expect(toMm(1, 'in')).toBe(25.4)
    expect(toMm(2.5, 'cm')).toBe(25)
    expect(fromMm(50.8, 'in')).toBeCloseTo(2)
  })

  it('round-trips inches and centimetres', () => {
    expect(convert(12, 'in', 'cm')).toBeCloseTo(30.48)
    expect(convert(30.48, 'cm', 'in')).toBeCloseTo(12)
  })

  it('formats for display without altering the value', () => {
    expect(formatLength(25.4, 'in')).toBe('1.00 in')
    expect(formatLength(100, 'cm', 1)).toBe('10.0 cm')
  })
})
