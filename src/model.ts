import type { Unit } from './engine/units'

/** One gift row as typed, in the display unit. Null means not filled in yet. */
export interface GiftRow {
  id: string
  name: string
  l: number | null
  w: number | null
  h: number | null
  qty: number | null
  /** Paper ids this gift may use. Empty means any paper. */
  allowed: string[]
  /** Lookup key the dimensions came from or belong to, such as "lego:75192-1". Empty for hand-entered gifts. */
  code: string
  /** Where the dimensions came from and how far to trust them. Shown under the row. */
  note: string
}

/**
 * What is remembered between weighings of a roll, so next time only the roll
 * itself needs weighing. Millimetres and grams, whatever the display unit.
 */
export interface WeighNotes {
  sampleWidthMm: number | null
  sampleLengthMm: number | null
  sampleGrams: number | null
  coreGrams: number | null
}

export const emptyWeigh = (): WeighNotes => ({ sampleWidthMm: null, sampleLengthMm: null, sampleGrams: null, coreGrams: null })

/** One piece of paper in stock as typed, in the display unit. */
export interface PaperRow {
  id: string
  name: string
  kind: 'roll' | 'sheet'
  pattern: string
  directional: boolean
  width: number | null
  length: number | null
  weigh: WeighNotes
}

export interface AppState {
  version: 1
  unit: Unit
  allowRotation: boolean
  seam: number | null
  margin: number | null
  /** Smallest side of a leftover worth keeping, in the display unit. */
  minUsable: number | null
  gifts: GiftRow[]
  papers: PaperRow[]
}

export const uid = (): string =>
  Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)

export function defaultState(): AppState {
  const rollId = uid()
  return {
    version: 1,
    unit: 'in',
    allowRotation: true,
    seam: 1,
    margin: 0.5,
    minUsable: 6,
    gifts: [{ id: uid(), name: 'Gift 1', l: 12, w: 8, h: 4, qty: 1, allowed: [], code: '', note: '' }],
    papers: [{ id: rollId, name: 'Roll 1', kind: 'roll', pattern: '', directional: false, width: 30, length: 300, weigh: emptyWeigh() }],
  }
}
