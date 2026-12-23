import type { Layout } from './layout'
import { optimize } from './optimizer'
import type { Allowances, Gift, Roll } from './types'

/** How a set of gifts would go on one paper on its own. */
export interface PaperFit {
  paper: Roll
  /** The plan for the gifts on this paper alone. */
  layout: Layout
  /** Gift boxes this paper can wrap, out of `total`. */
  placed: number
  total: number
  /** Paper area left over once the cuts are made, mm². */
  leftoverMm2: number
}

/**
 * Plan the gifts on each paper by itself and rank the papers: those that wrap
 * the most gifts first, then the one that leaves the least paper over, so a
 * nearly finished roll is used up before a fresh one is started. Ties keep the
 * order given.
 */
export function rankPapers(gifts: Gift[], papers: Roll[], allowances: Allowances, allowRotation = true): PaperFit[] {
  const total = gifts.reduce((n, g) => n + g.quantity, 0)
  const fits = papers.map((paper, i) => {
    const layout = optimize(gifts, [paper], allowances, allowRotation)
    const placed = layout.rolls.reduce((n, r) => n + r.placements.length, 0)
    const leftoverMm2 = Math.max(0, paper.widthMm * paper.lengthMm - layout.consumedAreaMm2)
    return { fit: { paper, layout, placed, total, leftoverMm2 }, i }
  })
  fits.sort((a, b) => b.fit.placed - a.fit.placed || a.fit.leftoverMm2 - b.fit.leftoverMm2 || a.i - b.i)
  return fits.map((f) => f.fit)
}
