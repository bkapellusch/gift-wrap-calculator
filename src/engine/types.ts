/** A rectangular box. All lengths in millimetres. */
export interface Box {
  lengthMm: number
  widthMm: number
  heightMm: number
}

export interface Gift {
  name: string
  box: Box
  quantity: number
  /** Restrict this gift to these paper ids. Empty or missing means any paper. */
  allowedPaperIds?: string[]
}

/**
 * Wrapping allowances in millimetres.
 * Defaults are placeholders pending the physical test in backlog item 0.4.
 */
export interface Allowances {
  /** Overlap where the paper edges meet around the box. */
  seamOverlapMm: number
  /** Extra paper per end, added on top of C/2 for the end fold. */
  endMarginMm: number
  /** Round each sheet dimension up to a multiple of this, so cuts land on whole ruler marks. Omit for exact sizes. */
  roundUpToMm?: number
}

export const DEFAULT_ALLOWANCES: Allowances = {
  seamOverlapMm: 25.4,
  endMarginMm: 12.7,
}

/** A box axis assignment and the rectangular sheet it requires. */
export interface SheetOption {
  /** A: the axis the paper wraps along. */
  axialMm: number
  /** B: cross-section width. */
  crossMm: number
  /** C: cross-section height; sets the end-fold allowance. */
  depthMm: number
  /** Sheet dimension that goes around the box: 2(B+C) + seam. */
  aroundMm: number
  /** Sheet dimension along the box: A + 2 * end allowance. */
  alongMm: number
}

/** A sheet option laid on paper: `widthMm` runs across the roll, `lengthMm` along it. */
export interface PlacedSheetOption {
  option: SheetOption
  widthMm: number
  lengthMm: number
  /** True when the "around" dimension runs along the roll rather than across it. */
  rotated: boolean
}

/**
 * A piece of wrapping paper in stock: a roll, or a leftover rectangular sheet
 * (kind 'sheet'). Lengths in millimetres. For a sheet, "width" is the edge cuts
 * are laid across and "length" the edge they are laid along.
 */
export interface Roll {
  id: string
  name: string
  widthMm: number
  lengthMm: number
  kind?: 'roll' | 'sheet'
  pattern?: string
  /** Directional pattern: sheets may not be rotated on this paper. */
  directional?: boolean
  /** Marks a hypothetical roll used to estimate what to buy; names the real roll it copies. */
  virtualOf?: string
  /** For a leftover cut from another paper: the id of that paper. */
  madeFrom?: string
}
