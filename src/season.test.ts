import { describe, expect, it } from 'vitest'
import { blackFriday, isChristmasSeason, useChristmasTheme } from './season'

const ymd = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()]

describe('blackFriday', () => {
  it('is the day after the fourth Thursday of November', () => {
    expect(ymd(blackFriday(2022))).toEqual([2022, 11, 25]) // Nov 1 was a Tuesday
    expect(ymd(blackFriday(2024))).toEqual([2024, 11, 29]) // Nov 1 was a Friday: latest possible
    expect(ymd(blackFriday(2025))).toEqual([2025, 11, 28])
    expect(ymd(blackFriday(2026))).toEqual([2026, 11, 27])
    expect(ymd(blackFriday(2027))).toEqual([2027, 11, 26])
    expect(ymd(blackFriday(2018))).toEqual([2018, 11, 23]) // Nov 1 was a Thursday: earliest possible
  })
})

describe('isChristmasSeason', () => {
  it('runs from Black Friday through Christmas Day, whatever the time of day', () => {
    expect(isChristmasSeason(new Date(2026, 10, 26, 23, 59))).toBe(false) // Thanksgiving
    expect(isChristmasSeason(new Date(2026, 10, 27, 0, 0))).toBe(true) // Black Friday
    expect(isChristmasSeason(new Date(2026, 11, 23, 12))).toBe(true)
    expect(isChristmasSeason(new Date(2026, 11, 25, 23, 59))).toBe(true) // Christmas Day
    expect(isChristmasSeason(new Date(2026, 11, 26, 0, 0))).toBe(false)
  })

  it('is off the rest of the year', () => {
    expect(isChristmasSeason(new Date(2027, 0, 1))).toBe(false)
    expect(isChristmasSeason(new Date(2027, 6, 4))).toBe(false)
    expect(isChristmasSeason(new Date(2027, 10, 25))).toBe(false) // Thanksgiving 2027
    expect(isChristmasSeason(new Date(2027, 10, 26))).toBe(true)
  })
})

describe('useChristmasTheme', () => {
  const july = new Date(2027, 6, 4)
  const dec = new Date(2026, 11, 20)
  it('follows the date unless the address asks for a theme', () => {
    expect(useChristmasTheme('', july)).toBe(false)
    expect(useChristmasTheme('', dec)).toBe(true)
    expect(useChristmasTheme('?theme=christmas', july)).toBe(true)
    expect(useChristmasTheme('?theme=plain', dec)).toBe(false)
    expect(useChristmasTheme('?theme=whatever', dec)).toBe(true)
  })
})
