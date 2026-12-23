import type { Gift, Roll } from './types'

/**
 * How much consuming one unit of area from this paper counts against a layout.
 * Fresh rolls cost 1, leftover sheets are nearly free so they get used first,
 * and hypothetical purchases cost more than anything in stock.
 */
export function paperWeight(paper: Roll): number {
  if (paper.virtualOf) return 5
  return paper.kind === 'sheet' ? 0.1 : 1
}

/** Whether the gift's paper restriction allows this paper. */
export function isEligible(gift: Gift, paper: Roll): boolean {
  const ids = gift.allowedPaperIds
  return !ids || ids.length === 0 || ids.includes(paper.virtualOf ?? paper.id)
}

/** The same paper turned a quarter turn. Only meaningful for leftover sheets. */
export function transposed(paper: Roll): Roll {
  return { ...paper, widthMm: paper.lengthMm, lengthMm: paper.widthMm }
}
