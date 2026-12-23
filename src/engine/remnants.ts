import { shelvesOf } from './cuts'
import type { Layout, RollLayout } from './layout'
import type { Roll } from './types'

const EPS = 1e-6

/** A rectangle of paper left over after the cuts, in the layout's own coordinates. */
export interface Remnant {
  rollId: string
  xMm: number
  yMm: number
  widthMm: number
  lengthMm: number
  /** tail: past the last cut. side: beside the sheets in a strip. gap: above a short sheet. */
  kind: 'tail' | 'side' | 'gap'
  /** Both sides are at least the minimum usable size. */
  reusable: boolean
}

export interface RollRemnants {
  pieces: Remnant[]
  /** Area that is discarded: unusable pieces inside the cut region, plus an unusable tail of a leftover sheet. */
  wasteAreaMm2: number
  /** Area of reusable pieces, including a roll's own tail, which simply stays on the roll. */
  reusableAreaMm2: number
}

/**
 * Everything left over on one paper after its cuts, split into reusable
 * remnants and waste. Together with the sheets, the pieces tile the consumed
 * region exactly.
 */
export function remnantsOf(rl: RollLayout, minUsableMm: number): RollRemnants {
  const { roll } = rl
  const W = roll.widthMm
  const pieces: Remnant[] = []
  const add = (kind: Remnant['kind'], xMm: number, yMm: number, widthMm: number, lengthMm: number) => {
    if (widthMm <= EPS || lengthMm <= EPS) return
    pieces.push({
      rollId: roll.id,
      xMm,
      yMm,
      widthMm,
      lengthMm,
      kind,
      reusable: widthMm >= minUsableMm - EPS && lengthMm >= minUsableMm - EPS,
    })
  }

  for (const s of shelvesOf(rl)) {
    const edge = Math.max(...s.placements.map((p) => p.xMm + p.placed.widthMm))
    add('side', edge, s.yMm, W - edge, s.heightMm)
    for (const p of s.placements) add('gap', p.xMm, s.yMm + p.placed.lengthMm, p.placed.widthMm, s.heightMm - p.placed.lengthMm)
  }
  if (rl.placements.length > 0) add('tail', 0, rl.usedLengthMm, W, roll.lengthMm - rl.usedLengthMm)

  let waste = 0
  let reusable = 0
  for (const p of pieces) {
    const area = p.widthMm * p.lengthMm
    if (p.reusable) reusable += area
    else if (p.kind !== 'tail' || roll.kind === 'sheet') waste += area
  }
  return { pieces, wasteAreaMm2: waste, reusableAreaMm2: reusable }
}

export interface LayoutRemnants {
  byRoll: Map<string, RollRemnants>
  wasteAreaMm2: number
  reusableAreaMm2: number
}

export function layoutRemnants(layout: Layout, minUsableMm: number): LayoutRemnants {
  const byRoll = new Map<string, RollRemnants>()
  let waste = 0
  let reusable = 0
  for (const rl of layout.rolls) {
    if (rl.placements.length === 0) continue
    const r = remnantsOf(rl, minUsableMm)
    byRoll.set(rl.roll.id, r)
    waste += r.wasteAreaMm2
    reusable += r.reusableAreaMm2
  }
  return { byRoll, wasteAreaMm2: waste, reusableAreaMm2: reusable }
}

/**
 * The stock after the user confirms the cuts in a layout were made.
 * - A roll loses the length used. If what is left is shorter than the minimum
 *   usable size it is dropped as waste. Reusable pieces beside or above sheets
 *   become new leftover sheets.
 * - A used leftover sheet is replaced by its reusable pieces.
 * Unused paper is untouched. Pieces are rounded down to a hundredth of a mm so
 * a leftover is never recorded larger than it is.
 */
export function applyLayout(
  stock: Roll[],
  layout: Layout,
  minUsableMm: number,
  newId: () => string,
): Roll[] {
  const down = (v: number) => Math.floor(v * 100 + 1e-6) / 100
  const next: Roll[] = []
  const added: Roll[] = []

  for (const paper of stock) {
    const rl = layout.rolls.find((r) => r.roll.id === paper.id && r.placements.length > 0)
    if (!rl) {
      next.push(paper)
      continue
    }
    const { pieces } = remnantsOf(rl, minUsableMm)
    for (const piece of pieces) {
      if (!piece.reusable || (piece.kind === 'tail' && paper.kind !== 'sheet')) continue
      added.push({
        id: newId(),
        name: `${paper.name} leftover`,
        kind: 'sheet',
        pattern: paper.pattern,
        madeFrom: paper.id,
        directional: paper.directional,
        widthMm: down(piece.widthMm),
        lengthMm: down(piece.lengthMm),
      })
    }
    if (paper.kind !== 'sheet') {
      const left = down(paper.lengthMm - rl.usedLengthMm)
      if (left >= minUsableMm - EPS) next.push({ ...paper, lengthMm: left })
    }
  }
  return [...next, ...added]
}
