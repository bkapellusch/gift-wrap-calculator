import { isEligible, optionsOnPaper, paperWeight } from './paper'
import { enumerateSheetOptions, placeOptions } from './sheet'
import { DEFAULT_ALLOWANCES, type Allowances, type Gift, type PlacedSheetOption, type Roll } from './types'

export interface Assignment {
  giftIndex: number
  rollId: string
  placed: PlacedSheetOption
}

export type UnplacedReason = 'no-roll-wide-enough' | 'out-of-paper' | 'no-allowed-paper'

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
 * Why a gift unit could not be placed, given what was seen while looking.
 * An empty stock reads as "nothing wide enough".
 */
export function unplacedReason(anyEligible: boolean, anyFits: boolean, hasPaper: boolean): UnplacedReason {
  if (hasPaper && !anyEligible) return 'no-allowed-paper'
  return anyFits ? 'out-of-paper' : 'no-roll-wide-enough'
}

/**
 * Sequential-cut baseline: gifts are cut one at a time off the start of a roll,
 * each taking the full roll width. Not optimal; it is the benchmark the
 * optimizer must beat. For each gift unit it picks the paper and orientation
 * that cost the least (leftover sheets are cheap) and still have length left.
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
    const counts = new Map<string, number>()
    for (let n = 0; n < gift.quantity; n++) {
      let best: { roll: Roll; p: PlacedSheetOption; cost: number } | undefined
      let anyEligible = false
      let anyFits = false
      for (const roll of rolls) {
        if (!isEligible(gift, roll)) continue
        anyEligible = true
        for (const p of optionsOnPaper(placements, roll)) {
          if (p.widthMm > roll.widthMm) continue
          anyFits = true
          if ((used[roll.id] ?? 0) + p.lengthMm > roll.lengthMm) continue
          const cost = p.lengthMm * roll.widthMm * paperWeight(roll)
          if (!best || cost < best.cost) best = { roll, p, cost }
        }
      }
      if (!best) {
        const r = unplacedReason(anyEligible, anyFits, rolls.length > 0)
        counts.set(r, (counts.get(r) ?? 0) + 1)
        continue
      }
      used[best.roll.id] = (used[best.roll.id] ?? 0) + best.p.lengthMm
      plan.assignments.push({ giftIndex, rollId: best.roll.id, placed: best.p })
      plan.sheetAreaMm2 += best.p.widthMm * best.p.lengthMm
      plan.consumedAreaMm2 += best.p.lengthMm * best.roll.widthMm
    }
    for (const [reason, count] of counts) plan.unplaced.push({ giftIndex, count, reason: reason as Unplaced['reason'] })
  })
  return plan
}
