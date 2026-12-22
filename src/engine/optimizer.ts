import { baselineLayout, placementsFor, summarize, type Layout, type Placement, type RollLayout } from './layout'
import { isEligible, optionsOnPaper, paperWeight, transposed } from './paper'
import { unplacedReason, type Unplaced } from './plan'
import type { Allowances, Gift, PlacedSheetOption, Roll } from './types'

const EPS = 1e-6

interface Item {
  giftIndex: number
  gift: Gift
  unit: number
  options: PlacedSheetOption[]
}

interface Shelf {
  y: number
  height: number
  usedWidth: number
}

interface RollState {
  roll: Roll
  shelves: Shelf[]
  placements: Placement[]
  used: number
}

type SortKey = 'area' | 'height' | 'width'

const minOf = (item: Item, f: (p: PlacedSheetOption) => number) => Math.min(...item.options.map(f))
const sortKeys: Record<SortKey, (i: Item) => number> = {
  area: (i) => minOf(i, (p) => p.widthMm * p.lengthMm),
  height: (i) => minOf(i, (p) => p.lengthMm),
  width: (i) => minOf(i, (p) => p.widthMm),
}

/**
 * Shelf packing across every paper in stock. Sheets go on full-width shelves
 * (strips cut across the paper), so every layout can be made with straight
 * cuts: first across between shelves, then along each shelf between sheets.
 * Each sheet picks, over all papers, shelves and orientations, the spot with
 * the lowest weighted extra paper use, preferring spots that need none.
 * With `compact`, each gift is limited to its minimum-area sheet on that paper.
 */
function packVariant(items: Item[], rolls: Roll[], order: SortKey, compact: boolean): Layout {
  const states: RollState[] = rolls.map((roll) => ({ roll, shelves: [], placements: [], used: 0 }))
  const sorted = [...items].sort(
    (a, b) => sortKeys[order](b) - sortKeys[order](a) || a.giftIndex - b.giftIndex || a.unit - b.unit,
  )
  const unplacedCounts = new Map<string, Unplaced>()

  for (const item of sorted) {
    type Cand = { st: RollState; p: PlacedSheetOption; shelf?: Shelf; cost: number; waste: number; slack: number }
    let best: Cand | undefined
    let anyEligible = false
    let anyWidthFits = false
    const better = (a: Cand, b: Cand) =>
      a.cost < b.cost - EPS ||
      (Math.abs(a.cost - b.cost) <= EPS && (a.waste < b.waste - EPS || (Math.abs(a.waste - b.waste) <= EPS && a.slack < b.slack - EPS)))

    for (const st of states) {
      if (!isEligible(item.gift, st.roll)) continue
      anyEligible = true
      const W = st.roll.widthMm
      const L = st.roll.lengthMm
      const weight = paperWeight(st.roll)
      let options = optionsOnPaper(item.options, st.roll)
      if (compact && options.length) {
        const min = Math.min(...options.map((p) => p.widthMm * p.lengthMm))
        options = options.filter((p) => p.widthMm * p.lengthMm <= min * (1 + 1e-9))
      }
      for (const p of options) {
        if (p.widthMm > W + EPS) continue
        anyWidthFits = true
        for (const shelf of st.shelves) {
          if (shelf.usedWidth + p.widthMm > W + EPS) continue
          const slack = W - shelf.usedWidth - p.widthMm
          let cand: Cand | undefined
          if (p.lengthMm <= shelf.height + EPS) {
            cand = { st, p, shelf, cost: 0, waste: (shelf.height - p.lengthMm) * p.widthMm, slack }
          } else if (shelf === st.shelves[st.shelves.length - 1] && shelf.y + p.lengthMm <= L + EPS) {
            cand = { st, p, shelf, cost: (p.lengthMm - shelf.height) * W * weight, waste: 0, slack }
          }
          if (cand && (!best || better(cand, best))) best = cand
        }
        if (st.used + p.lengthMm <= L + EPS) {
          const cand: Cand = { st, p, cost: p.lengthMm * W * weight, waste: 0, slack: W - p.widthMm }
          if (!best || better(cand, best)) best = cand
        }
      }
    }

    if (!best) {
      const reason = unplacedReason(anyEligible, anyWidthFits, rolls.length > 0)
      const key = `${item.giftIndex}:${reason}`
      const u = unplacedCounts.get(key) ?? { giftIndex: item.giftIndex, count: 0, reason }
      u.count++
      unplacedCounts.set(key, u)
      continue
    }

    const { st, p } = best
    let shelf = best.shelf
    if (!shelf) {
      shelf = { y: st.used, height: p.lengthMm, usedWidth: 0 }
      st.shelves.push(shelf)
    } else if (p.lengthMm > shelf.height) {
      shelf.height = p.lengthMm
    }
    st.placements.push({
      giftIndex: item.giftIndex,
      unit: item.unit,
      rollId: st.roll.id,
      xMm: shelf.usedWidth,
      yMm: shelf.y,
      placed: p,
    })
    shelf.usedWidth += p.widthMm
    st.used = Math.max(st.used, shelf.y + shelf.height)
  }

  const rls: RollLayout[] = states.map((s) => ({ roll: s.roll, placements: s.placements, usedLengthMm: s.used }))
  return summarize(rls, [...unplacedCounts.values()])
}

const placedCount = (l: Layout) => l.rolls.reduce((n, r) => n + r.placements.length, 0)

/** Lexicographic: wrap the most gifts, then use the least (weighted) paper. */
export function isBetter(a: Layout, b: Layout): boolean {
  const pa = placedCount(a)
  const pb = placedCount(b)
  if (pa !== pb) return pa > pb
  return a.costMm2 < b.costMm2 - EPS
}

/**
 * Deterministic heuristic over the whole gift list and paper stock. Runs shelf
 * packing with several sort orders, orientation policies, and (for leftover
 * sheets) both ways round, then keeps the best layout. Leftover sheets are
 * weighted as nearly free so they are used before fresh rolls. The sequential
 * baseline is a candidate too, so the result is never worse than it. This is
 * a heuristic: it makes no claim of global optimality.
 */
export function optimize(
  gifts: Gift[],
  rolls: Roll[],
  allowances: Allowances,
  allowRotation = true,
): Layout {
  const items: Item[] = gifts.flatMap((gift, giftIndex) => {
    const options = placementsFor(gift, allowances, allowRotation)
    return Array.from({ length: gift.quantity }, (_, unit) => ({ giftIndex, gift, unit, options }))
  })
  // A plain sheet can be laid either way round; try both.
  const turned = rolls.map((r) => (r.kind === 'sheet' && !r.directional ? transposed(r) : r))
  const stocks = rolls.some((r, i) => turned[i] !== r) ? [rolls, turned] : [rolls]

  let best = baselineLayout(gifts, rolls, allowances, allowRotation)
  for (const stock of stocks) {
    for (const compact of [false, true]) {
      for (const order of Object.keys(sortKeys) as SortKey[]) {
        const cand = packVariant(items, stock, order, compact)
        if (isBetter(cand, best)) best = cand
      }
    }
  }
  return best
}
