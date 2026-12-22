import { optimize } from './optimizer'
import type { Allowances, Gift, Roll } from './types'

export interface PurchaseSuggestion {
  /** The roll to buy more of (a copy of one already in stock). */
  rollName: string
  rollWidthMm: number
  /** Extra length of that roll needed on top of the stock. */
  lengthMm: number
}

const HUGE_MM = 1e8

/**
 * If the stock cannot wrap everything, estimate the least extra paper to buy.
 * For each distinct roll in stock, pretends an unlimited extra roll just like
 * it exists, re-optimizes with real stock strongly preferred, and measures how
 * much of the pretend roll gets used. Returns the smallest purchase that
 * wraps everything, or undefined if nothing needs buying or no purchase would
 * help (for example a gift restricted to paper you do not have).
 */
export function suggestPurchase(
  gifts: Gift[],
  stock: Roll[],
  allowances: Allowances,
  allowRotation = true,
): PurchaseSuggestion | undefined {
  const base = optimize(gifts, stock, allowances, allowRotation)
  if (base.unplaced.length === 0) return undefined

  const real = stock.filter((r) => r.kind !== 'sheet' && !r.virtualOf)
  const seen = new Set<string>()
  let best: (PurchaseSuggestion & { area: number }) | undefined
  for (const r of real) {
    const key = `${r.widthMm}|${r.directional ? 1 : 0}|${r.id}`
    if (seen.has(key)) continue
    seen.add(key)
    const virtual: Roll = {
      ...r,
      id: `buy:${r.id}`,
      name: `New ${r.name}`,
      lengthMm: HUGE_MM,
      virtualOf: r.id,
    }
    const layout = optimize(gifts, [...stock, virtual], allowances, allowRotation)
    if (layout.unplaced.length > 0) continue
    const used = layout.rolls.find((l) => l.roll.id === virtual.id)?.usedLengthMm ?? 0
    if (used <= 0) continue
    const area = used * r.widthMm
    if (!best || area < best.area) best = { rollName: r.name, rollWidthMm: r.widthMm, lengthMm: used, area }
  }
  return best && { rollName: best.rollName, rollWidthMm: best.rollWidthMm, lengthMm: best.lengthMm }
}
