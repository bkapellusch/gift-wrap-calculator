import {
  DEFAULT_ALLOWANCES,
  type Allowances,
  type Box,
  type Gift,
  type PlacedSheetOption,
  type SheetOption,
} from './types'

const EPS = 1e-9

/** Round up to a multiple of `stepMm`, ignoring float noise so an exact multiple stays put. */
export function roundUp(valueMm: number, stepMm?: number): number {
  if (!stepMm || stepMm <= 0) return valueMm
  return Math.ceil(valueMm / stepMm - 1e-9) * stepMm
}

/** Sheet needed when the box is wrapped with axial length A, cross-section B and height C. */
export function sheetFor(
  axialMm: number,
  crossMm: number,
  depthMm: number,
  allowances: Allowances = DEFAULT_ALLOWANCES,
): SheetOption {
  if (![axialMm, crossMm, depthMm].every((d) => Number.isFinite(d) && d > 0)) {
    throw new RangeError('Box dimensions must be positive, finite numbers')
  }
  const endMm = depthMm / 2 + allowances.endMarginMm
  return {
    axialMm,
    crossMm,
    depthMm,
    aroundMm: roundUp(2 * (crossMm + depthMm) + allowances.seamOverlapMm, allowances.roundUpToMm),
    alongMm: roundUp(axialMm + 2 * endMm, allowances.roundUpToMm),
  }
}

/**
 * Every distinct axis assignment for a box. A, B and C are a permutation of the
 * three dimensions. B and C are not interchangeable because C sets the end fold.
 * Assignments that produce the same sheet (e.g. for cubes) are collapsed.
 */
export function enumerateSheetOptions(
  box: Box,
  allowances: Allowances = DEFAULT_ALLOWANCES,
): SheetOption[] {
  const d = [box.lengthMm, box.widthMm, box.heightMm]
  const perms: [number, number, number][] = [
    [d[0]!, d[1]!, d[2]!],
    [d[0]!, d[2]!, d[1]!],
    [d[1]!, d[0]!, d[2]!],
    [d[1]!, d[2]!, d[0]!],
    [d[2]!, d[0]!, d[1]!],
    [d[2]!, d[1]!, d[0]!],
  ]
  const options: SheetOption[] = []
  for (const [a, b, c] of perms) {
    const opt = sheetFor(a, b, c, allowances)
    const dup = options.some(
      (o) => Math.abs(o.aroundMm - opt.aroundMm) < EPS && Math.abs(o.alongMm - opt.alongMm) < EPS,
    )
    if (!dup) options.push(opt)
  }
  return options
}

/**
 * Lay each option on paper. With rotation allowed, the sheet can go either way
 * round; for directional patterns pass allowRotation=false so "around" always
 * runs across the roll width.
 */
export function placeOptions(
  options: SheetOption[],
  allowRotation = true,
): PlacedSheetOption[] {
  const placed: PlacedSheetOption[] = []
  for (const option of options) {
    placed.push({ option, widthMm: option.aroundMm, lengthMm: option.alongMm, rotated: false })
    const square = Math.abs(option.aroundMm - option.alongMm) < EPS
    if (allowRotation && !square) {
      placed.push({ option, widthMm: option.alongMm, lengthMm: option.aroundMm, rotated: true })
    }
  }
  return placed
}

export function sheetArea(o: { aroundMm: number; alongMm: number }): number {
  return o.aroundMm * o.alongMm
}

/** The smallest-area sheet for one box, ignoring roll constraints. */
export function smallestSheet(
  box: Box,
  allowances: Allowances = DEFAULT_ALLOWANCES,
): SheetOption {
  const options = enumerateSheetOptions(box, allowances)
  return options.reduce((best, o) => (sheetArea(o) < sheetArea(best) ? o : best))
}

/** Lower bound on paper area for a gift list: sum of each gift's smallest sheet × quantity. */
export function minimumPaperAreaMm2(
  gifts: Gift[],
  allowances: Allowances = DEFAULT_ALLOWANCES,
): number {
  return gifts.reduce((sum, g) => {
    if (!Number.isInteger(g.quantity) || g.quantity < 0) {
      throw new RangeError(`Invalid quantity for "${g.name}"`)
    }
    return sum + g.quantity * sheetArea(smallestSheet(g.box, allowances))
  }, 0)
}
