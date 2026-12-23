import { describe, expect, it } from 'vitest'
import { validateLayout } from './layout'
import { rankPapers } from './suggest'
import type { Allowances, Gift, Roll } from './types'
import { toMm } from './units'

const allow: Allowances = { seamOverlapMm: toMm(1, 'in'), endMarginMm: toMm(0.5, 'in') }
const gift = (name: string, l: number, w: number, h: number, quantity = 1): Gift => ({
  name,
  quantity,
  box: { lengthMm: toMm(l, 'in'), widthMm: toMm(w, 'in'), heightMm: toMm(h, 'in') },
})
const roll = (id: string, widthIn: number, lengthIn: number, kind: Roll['kind'] = 'roll'): Roll => ({
  id,
  name: id,
  kind,
  widthMm: toMm(widthIn, 'in'),
  lengthMm: toMm(lengthIn, 'in'),
})
const ids = (fits: ReturnType<typeof rankPapers>) => fits.map((f) => f.paper.id)

describe('rankPapers', () => {
  const gifts = [gift('Book', 12, 8, 4, 2)] // two 25 x 17 sheets, side by side on 60-inch paper

  it('prefers the paper that wraps everything and leaves the least over', () => {
    const fits = rankPapers(gifts, [roll('fresh', 30, 300), roll('nearly done', 30, 40), roll('mid', 30, 120)], allow)
    expect(ids(fits)).toEqual(['nearly done', 'mid', 'fresh'])
    expect(fits[0]!.placed).toBe(2)
    expect(fits[0]!.total).toBe(2)
  })

  it('puts paper that cannot wrap everything after paper that can, however little it would leave', () => {
    const fits = rankPapers(gifts, [roll('too short', 30, 20), roll('big', 30, 300), roll('too narrow', 10, 300)], allow)
    expect(ids(fits)).toEqual(['big', 'too short', 'too narrow'])
    expect(fits.map((f) => f.placed)).toEqual([2, 1, 0])
  })

  it('counts leftover as paper area not consumed by the cuts', () => {
    const [fit] = rankPapers(gifts, [roll('r', 30, 100)], allow)
    const consumed = fit!.layout.consumedAreaMm2
    expect(fit!.leftoverMm2).toBeCloseTo(toMm(30, 'in') * toMm(100, 'in') - consumed, 6)
  })

  it('considers leftover sheets too, and every plan is valid', () => {
    const fits = rankPapers(gifts, [roll('roll', 30, 300), roll('scrap', 36, 30, 'sheet')], allow)
    expect(ids(fits)[0]).toBe('scrap')
    for (const f of fits) expect(validateLayout(f.layout, gifts, allow, true)).toEqual([])
  })

  it('keeps the given order on ties and returns nothing for no paper', () => {
    expect(ids(rankPapers(gifts, [roll('a', 30, 100), roll('b', 30, 100)], allow))).toEqual(['a', 'b'])
    expect(rankPapers(gifts, [], allow)).toEqual([])
  })
})
