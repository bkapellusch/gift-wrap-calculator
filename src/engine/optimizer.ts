import { baselineLayout, placementsFor, summarize, type Layout, type Placement, type RollLayout } from './layout'
import type { Unplaced } from './plan'
import type { Allowances, Gift, PlacedSheetOption, Roll } from './types'

const EPS = 1e-6

interface Item {
  giftIndex: number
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
 * Shelf packing across every roll. Sheets go on full-width shelves (strips cut
 * across the roll), so every layout can be made with straight cuts: first across
 * the roll between shelves, then along each shelf between sheets.
 * Each sheet picks, over all rolls, shelves and orientations, the spot that
 * consumes the least extra roll area, preferring spots that need none.
 */
function packVariant(items: Item[], rolls: Roll[], order: SortKey): Layout {
  const states: RollState[] = rolls.map((roll) => ({ roll, shelves: [], placements: [], used: 0 }))
  const sorted = [...items].sort(
    (a, b) => sortKeys[order](b) - sortKeys[order](a) || a.giftIndex - b.giftIndex || a.unit - b.unit,
  )
  const unplacedCounts = new Map<string, Unplaced>()

  for (const item of sorted) {
    type Cand = { st: RollState; p: PlacedSheetOption; shelf?: Shelf; delta: number; waste: number; slack: number }
    let best: Cand | undefined
    let anyWidthFits = false
    const better = (a: Cand, b: Cand) =>
      a.delta * a.st.roll.widthMm < b.delta * b.st.roll.widthMm - EPS ||
      (Math.abs(a.delta * a.st.roll.widthMm - b.delta * b.st.roll.widthMm) <= EPS &&
        (a.waste < b.waste - EPS || (Math.abs(a.waste - b.waste) <= EPS && a.slack < b.slack - EPS)))

    for (const st of states) {
      const W = st.roll.widthMm
      const L = st.roll.lengthMm
      for (const p of item.options) {
        if (p.widthMm > W + EPS) continue
        anyWidthFits = true
        for (const shelf of st.shelves) {
          if (shelf.usedWidth + p.widthMm > W + EPS) continue
          const slack = W - shelf.usedWidth - p.widthMm
          let cand: Cand | undefined
          if (p.lengthMm <= shelf.height + EPS) {
            cand = { st, p, shelf, delta: 0, waste: (shelf.height - p.lengthMm) * p.widthMm, slack }
          } else if (shelf === st.shelves[st.shelves.length - 1] && shelf.y + p.lengthMm <= L + EPS) {
            cand = { st, p, shelf, delta: p.lengthMm - shelf.height, waste: 0, slack }
          }
          if (cand && (!best || better(cand, best))) best = cand
        }
        if (st.used + p.lengthMm <= L + EPS) {
          const cand: Cand = { st, p, delta: p.lengthMm, waste: 0, slack: W - p.widthMm }
          if (!best || better(cand, best)) best = cand
        }
      }
    }

    if (!best) {
      const reason = anyWidthFits ? 'out-of-paper' : 'no-roll-wide-enough'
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

/** Lexicographic: wrap the most gifts, then consume the least roll area. */
export function isBetter(a: Layout, b: Layout): boolean {
  const pa = placedCount(a)
  const pb = placedCount(b)
  if (pa !== pb) return pa > pb
  return a.consumedAreaMm2 < b.consumedAreaMm2 - EPS
}

/**
 * Deterministic heuristic over the whole gift list. Runs shelf packing with
 * several sort orders and orientation policies and keeps the best result. The sequential-cut baseline is
 * a candidate too, so the result is never worse than it. This is a heuristic:
 * it makes no claim of global optimality.
 */
export function optimize(
  gifts: Gift[],
  rolls: Roll[],
  allowances: Allowances,
  allowRotation = true,
): Layout {
  const items: Item[] = gifts.flatMap((g, giftIndex) => {
    const options = placementsFor(g, allowances, allowRotation)
    return Array.from({ length: g.quantity }, (_, unit) => ({ giftIndex, unit, options }))
  })
  // Second orientation policy: restrict every gift to its minimum-area sheet
  // (either rotation). It often packs tighter than letting each sheet chase the
  // cheapest-looking spot, which can strand width on a shelf.
  const compact = items.map((it) => {
    const min = Math.min(...it.options.map((p) => p.widthMm * p.lengthMm))
    return { ...it, options: it.options.filter((p) => p.widthMm * p.lengthMm <= min * (1 + 1e-9)) }
  })
  let best = baselineLayout(gifts, rolls, allowances, allowRotation)
  for (const set of [items, compact]) {
    for (const order of Object.keys(sortKeys) as SortKey[]) {
      const cand = packVariant(set, rolls, order)
      if (isBetter(cand, best)) best = cand
    }
  }
  return best
}
