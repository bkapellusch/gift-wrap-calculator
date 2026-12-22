import type { Placement, RollLayout } from './layout'

const EPS = 1e-6

/** One full-width strip of a roll: sheets sit side by side along it. */
export interface Shelf {
  yMm: number
  heightMm: number
  /** Sheets left to right. */
  placements: Placement[]
  /** Distance from the roll start of the straight cut across the whole roll that frees this strip. */
  cutAcrossAtMm: number
  /** Cut positions measured from the roll's left edge, to run along the strip, left to right. */
  cutsAlongAtMm: number[]
}

/**
 * Group a roll's sheets into strips and derive the straight cuts that produce
 * them: first across the roll between strips, then along each strip. Works for
 * any layout whose sheets share strip start positions (all of ours do).
 */
export function shelvesOf(rl: RollLayout): Shelf[] {
  const sorted = [...rl.placements].sort((a, b) => a.yMm - b.yMm || a.xMm - b.xMm)
  const shelves: Shelf[] = []
  for (const p of sorted) {
    let shelf = shelves.find((s) => Math.abs(s.yMm - p.yMm) < EPS)
    if (!shelf) {
      shelf = { yMm: p.yMm, heightMm: 0, placements: [], cutAcrossAtMm: 0, cutsAlongAtMm: [] }
      shelves.push(shelf)
    }
    shelf.placements.push(p)
    shelf.heightMm = Math.max(shelf.heightMm, p.placed.lengthMm)
  }
  for (const s of shelves) {
    s.placements.sort((a, b) => a.xMm - b.xMm)
    s.cutAcrossAtMm = s.yMm + s.heightMm
    s.cutsAlongAtMm = s.placements
      .map((p) => p.xMm + p.placed.widthMm)
      .filter((x) => x < rl.roll.widthMm - EPS)
  }
  return shelves
}
