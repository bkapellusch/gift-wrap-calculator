import { isEligible, paperWeight } from './paper'
import { planSequential, type Unplaced } from './plan'
import { enumerateSheetOptions, placeOptions } from './sheet'
import type { Allowances, Gift, PlacedSheetOption, Roll } from './types'

const EPS = 1e-6

/** One cut sheet positioned on a roll. x runs across the roll width, y along its length. */
export interface Placement {
  giftIndex: number
  /** Which of the gift's `quantity` boxes this sheet wraps (0-based). */
  unit: number
  rollId: string
  xMm: number
  yMm: number
  placed: PlacedSheetOption
}

export interface RollLayout {
  roll: Roll
  placements: Placement[]
  /** Length of roll consumed, measured to the far edge of the last cut. */
  usedLengthMm: number
}

export interface Layout {
  rolls: RollLayout[]
  unplaced: Unplaced[]
  /** Area covered by sheets, mm². */
  sheetAreaMm2: number
  /** Full-width roll area consumed, mm². */
  consumedAreaMm2: number
  /** Consumed area weighted by how costly each paper is to use. Lower is better. */
  costMm2: number
}

/** Every distinct way to lay one gift's sheet on paper. */
export function placementsFor(
  gift: Gift,
  allowances: Allowances,
  allowRotation: boolean,
): PlacedSheetOption[] {
  const all = placeOptions(enumerateSheetOptions(gift.box, allowances), allowRotation)
  const out: PlacedSheetOption[] = []
  for (const p of all) {
    const i = out.findIndex((q) => Math.abs(q.widthMm - p.widthMm) < EPS && Math.abs(q.lengthMm - p.lengthMm) < EPS)
    if (i < 0) out.push(p)
    // Same size reachable without rotating: keep that one, so directional paper can still use it.
    else if (out[i]!.rotated && !p.rotated) out[i] = p
  }
  return out
}

export function summarize(rolls: RollLayout[], unplaced: Unplaced[]): Layout {
  let sheet = 0
  let consumed = 0
  let cost = 0
  for (const r of rolls) {
    consumed += r.roll.widthMm * r.usedLengthMm
    cost += r.roll.widthMm * r.usedLengthMm * paperWeight(r.roll)
    for (const p of r.placements) sheet += p.placed.widthMm * p.placed.lengthMm
  }
  return { rolls, unplaced, sheetAreaMm2: sheet, consumedAreaMm2: consumed, costMm2: cost }
}

/** The sequential-cut baseline expressed as a layout: one full-width shelf per sheet. */
export function baselineLayout(
  gifts: Gift[],
  rolls: Roll[],
  allowances: Allowances,
  allowRotation: boolean,
): Layout {
  const plan = planSequential(gifts, rolls, allowances, allowRotation)
  const unitCounter = new Map<number, number>()
  const rls: RollLayout[] = rolls.map((roll) => ({ roll, placements: [], usedLengthMm: 0 }))
  for (const a of plan.assignments) {
    const rl = rls.find((r) => r.roll.id === a.rollId)!
    const unit = unitCounter.get(a.giftIndex) ?? 0
    unitCounter.set(a.giftIndex, unit + 1)
    rl.placements.push({ giftIndex: a.giftIndex, unit, rollId: a.rollId, xMm: 0, yMm: rl.usedLengthMm, placed: a.placed })
    rl.usedLengthMm += a.placed.lengthMm
  }
  return summarize(rls, plan.unplaced)
}

/**
 * Check a layout against the rules in the README: every sheet is a valid sheet
 * for its gift, lies fully on its roll, overlaps nothing, and every gift is
 * either placed or reported unplaced. Returns human-readable problems; empty means valid.
 */
export function validateLayout(
  layout: Layout,
  gifts: Gift[],
  allowances: Allowances,
  allowRotation: boolean,
): string[] {
  const errors: string[] = []
  const placedCount = new Map<number, number>()
  const seen = new Set<string>()

  for (const rl of layout.rolls) {
    const { roll } = rl
    let maxEnd = 0
    rl.placements.forEach((p, i) => {
      const gift = gifts[p.giftIndex]
      const label = `${gift?.name ?? `gift ${p.giftIndex}`} #${p.unit + 1} on ${roll.name}`
      if (!gift) return void errors.push(`${label}: unknown gift`)
      if (p.unit < 0 || p.unit >= gift.quantity || !Number.isInteger(p.unit))
        errors.push(`${label}: unit index out of range`)
      const key = `${p.giftIndex}:${p.unit}`
      if (seen.has(key)) errors.push(`${label}: placed more than once`)
      seen.add(key)
      placedCount.set(p.giftIndex, (placedCount.get(p.giftIndex) ?? 0) + 1)

      const { widthMm: w, lengthMm: h } = p.placed
      const valid = placementsFor(gift, allowances, allowRotation).some(
        (q) => Math.abs(q.widthMm - w) < EPS && Math.abs(q.lengthMm - h) < EPS,
      )
      if (!valid) errors.push(`${label}: sheet ${w.toFixed(1)}×${h.toFixed(1)} mm is not a valid wrap for this box`)
      if (p.rollId !== roll.id) errors.push(`${label}: roll id mismatch`)
      if (!isEligible(gift, roll)) errors.push(`${label}: this gift is restricted from that paper`)
      if (roll.directional && p.placed.rotated) errors.push(`${label}: rotated on directional paper`)

      if (p.xMm < -EPS || p.yMm < -EPS || p.xMm + w > roll.widthMm + EPS || p.yMm + h > roll.lengthMm + EPS)
        errors.push(`${label}: extends beyond the roll`)
      maxEnd = Math.max(maxEnd, p.yMm + h)

      for (let j = i + 1; j < rl.placements.length; j++) {
        const q = rl.placements[j]!
        const overlapX = p.xMm < q.xMm + q.placed.widthMm - EPS && q.xMm < p.xMm + w - EPS
        const overlapY = p.yMm < q.yMm + q.placed.lengthMm - EPS && q.yMm < p.yMm + h - EPS
        if (overlapX && overlapY) errors.push(`${label}: overlaps ${gifts[q.giftIndex]?.name ?? '?'} #${q.unit + 1}`)
      }
    })
    if (rl.usedLengthMm + EPS < maxEnd) errors.push(`${roll.name}: reported length used is shorter than its cuts`)
    if (rl.usedLengthMm > roll.lengthMm + EPS) errors.push(`${roll.name}: uses more paper than the roll holds`)
  }

  gifts.forEach((g, gi) => {
    const unplaced = layout.unplaced.filter((u) => u.giftIndex === gi).reduce((s, u) => s + u.count, 0)
    const placed = placedCount.get(gi) ?? 0
    if (placed + unplaced !== g.quantity)
      errors.push(`${g.name}: ${placed} placed + ${unplaced} unplaced does not equal quantity ${g.quantity}`)
  })
  return errors
}
