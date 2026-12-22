import { enumerateSheetOptions, placeOptions } from './sheet'
import { DEFAULT_ALLOWANCES, type Allowances, type Gift, type PlacedSheetOption, type Roll } from './types'

export interface Assignment {
  giftIndex: number
  rollId: string
  placed: PlacedSheetOption
}

export type UnplacedReason = 'no-roll-wide-enough' | 'out-of-paper'

export interface Unplaced {
  giftIndex: number
  count: number
  reason: UnplacedReason
}

export interface BaselinePlan {
  assignments: Assignment[]
  unplaced: Unplaced[]
  /** Roll length consumed per roll id, in mm. */
  usedLengthMm: Record<string, number>
  /** Paper area actually covered by sheets, mm². */
  sheetAreaMm2: number
  /** Roll area consumed (full roll width × length used), mm². */
  consumedAreaMm2: number
}

/**
 * Sequential-cut baseline: gifts are cut one at a time off the start of a roll,
 * each taking the full roll width. Not optimal; it is the benchmark the Phase 2
 * optimizer must beat. For each gift unit it picks the roll and orientation that
 * consume the least paper area and still have length left.
 */
export function planSequential(
  gifts: Gift[],
  rolls: Roll[],
  allowances: Allowances = DEFAULT_ALLOWANCES,
  allowRotation = true,
): BaselinePlan {
  const used: Record<string, number> = Object.fromEntries(rolls.map((r) => [r.id, 0]))
  const plan: BaselinePlan = {
    assignments: [],
    unplaced: [],
    usedLengthMm: used,
    sheetAreaMm2: 0,
    consumedAreaMm2: 0,
  }

  gifts.forEach((gift, giftIndex) => {
    const placements = placeOptions(enumerateSheetOptions(gift.box, allowances), allowRotation)
    let outOfPaper = 0
    let tooWide = 0
    for (let n = 0; n < gift.quantity; n++) {
      let best: { roll: Roll; p: PlacedSheetOption; cost: number } | undefined
      let anyFits = false
      for (const roll of rolls) {
        for (const p of placements) {
          if (p.widthMm > roll.widthMm) continue
          anyFits = true
          if ((used[roll.id] ?? 0) + p.lengthMm > roll.lengthMm) continue
          const cost = p.lengthMm * roll.widthMm
          if (!best || cost < best.cost) best = { roll, p, cost }
        }
      }
      if (!best) {
        if (anyFits) outOfPaper++
        else tooWide++
        continue
      }
      used[best.roll.id] = (used[best.roll.id] ?? 0) + best.p.lengthMm
      plan.assignments.push({ giftIndex, rollId: best.roll.id, placed: best.p })
      plan.sheetAreaMm2 += best.p.widthMm * best.p.lengthMm
      plan.consumedAreaMm2 += best.cost
    }
    if (tooWide) plan.unplaced.push({ giftIndex, count: tooWide, reason: 'no-roll-wide-enough' })
    if (outOfPaper) plan.unplaced.push({ giftIndex, count: outOfPaper, reason: 'out-of-paper' })
  })
  return plan
}
