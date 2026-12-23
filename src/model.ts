import type { Unit } from './engine/units'

/** One gift as typed, in the display unit. Null means not filled in yet. Two of the same thing are two rows. */
export interface GiftRow {
  id: string
  name: string
  l: number | null
  w: number | null
  h: number | null
  /** Who the gift is for. Free text, may be empty. */
  giftee: string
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

/** An occasion papers can be filed under. The user keeps this list in Settings. */
export interface Occasion {
  id: string
  name: string
}

/** What a new install starts with. The ids are fixed so papers saved earlier still match. */
export const defaultOccasions = (): Occasion[] => [
  { id: 'christmas', name: 'Christmas' },
  { id: 'birthday', name: 'Birthday' },
  { id: 'other', name: 'Other' },
]

/** One piece of paper in stock as typed, in the display unit. */
export interface PaperRow {
  id: string
  name: string
  kind: 'roll' | 'sheet'
  /** Id of one of the state's occasions, or empty for none. */
  occasion: string
  width: number | null
  length: number | null
  weigh: WeighNotes
}

/** The wrapping session: which gifts to wrap now, for what occasion, on which paper. */
export interface Session {
  /** Ids of the gifts picked for this session. */
  giftIds: string[]
  /** An occasion id, 'any' for paper of any occasion, or empty when not picked yet. */
  occasion: string
  /** The paper picked by hand, or empty to use the suggested one. */
  paperId: string
}

export const emptySession = (): Session => ({ giftIds: [], occasion: '', paperId: '' })

export interface AppState {
  version: 1
  unit: Unit
  allowRotation: boolean
  occasions: Occasion[]
  seam: number | null
  margin: number | null
  /** Smallest side of a leftover worth keeping, in the display unit. */
  minUsable: number | null
  gifts: GiftRow[]
  papers: PaperRow[]
  session: Session
}

export const uid = (): string =>
  Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4)

export function defaultState(): AppState {
  const rollId = uid()
  const giftId = uid()
  return {
    version: 1,
    unit: 'in',
    allowRotation: true,
    occasions: defaultOccasions(),
    seam: 1,
    margin: 0.5,
    minUsable: 6,
    gifts: [{ id: giftId, name: 'Gift 1', l: 12, w: 8, h: 4, giftee: '', code: '', note: '' }],
    papers: [{ id: rollId, name: 'Roll 1', kind: 'roll', occasion: 'other', width: 30, length: 300, weigh: emptyWeigh() }],
    session: { giftIds: [giftId], occasion: 'other', paperId: '' },
  }
}
