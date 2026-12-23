import { defaultOccasions, defaultState, emptySession, emptyWeigh, uid, type Occasion, type Session, type AppState, type GiftRow, type PaperRow, type WeighNotes } from './model'

export const STORAGE_KEY = 'gift-wrap-calculator:state'

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A saved quantity above this is treated as junk rather than turned into that many rows. */
const MAX_COPIES = 100

const positive = (v: unknown): number | null => {
  const n = num(v)
  return n !== null && n > 0 ? n : null
}

function weighNotes(v: unknown): WeighNotes {
  if (!isObj(v)) return emptyWeigh()
  const core = num(v.coreGrams)
  return {
    sampleWidthMm: positive(v.sampleWidthMm),
    sampleLengthMm: positive(v.sampleLengthMm),
    sampleGrams: positive(v.sampleGrams),
    coreGrams: core !== null && core >= 0 ? core : null,
  }
}

/**
 * Turn stored text back into state. Anything malformed is repaired or dropped
 * rather than trusted, and null comes back when the text is not usable at all,
 * so the caller falls back to defaults instead of crashing on a bad save.
 */
function parseOccasions(v: unknown): Occasion[] {
  if (!Array.isArray(v)) return defaultOccasions()
  const seen = new Set<string>()
  const out: Occasion[] = []
  for (const o of v) {
    if (!isObj(o) || typeof o.id !== 'string' || !o.id || seen.has(o.id)) continue
    seen.add(o.id)
    out.push({ id: o.id, name: str(o.name) })
  }
  return out
}

export function parseState(text: string | null): AppState | null {
  if (!text) return null
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!isObj(raw) || raw.version !== 1) return null
  const d = defaultState()

  const occasions = parseOccasions(raw.occasions)
  const occasionIds = new Set(occasions.map((o) => o.id))
  // Saved before the rename from "category" still counts.
  const occasionOf = (p: Record<string, unknown>) => [p.occasion, p.category].find((v): v is string => typeof v === 'string' && occasionIds.has(v)) ?? ''

  const papers: PaperRow[] = (Array.isArray(raw.papers) ? raw.papers : []).filter(isObj).map((p) => ({
    id: str(p.id) || uid(),
    name: str(p.name),
    kind: p.kind === 'sheet' ? 'sheet' : 'roll',
    occasion: occasionOf(p),
    width: num(p.width),
    length: num(p.length),
    weigh: weighNotes(p.weigh),
  }))
  const ids = new Set(papers.map((p) => p.id))
  if (ids.size !== papers.length) return null // duplicate ids would corrupt references

  // Gifts used to carry a quantity. One saved with a quantity of n becomes n rows:
  // the first keeps its id, and the copies stand in for it wherever it was picked.
  const copiesOf = new Map<string, string[]>()
  const gifts: GiftRow[] = (Array.isArray(raw.gifts) ? raw.gifts : []).filter(isObj).flatMap((g) => {
    const row: GiftRow = {
      id: str(g.id) || uid(),
      name: str(g.name),
      l: num(g.l),
      w: num(g.w),
      h: num(g.h),
      giftee: str(g.giftee),
      code: str(g.code),
      note: str(g.note),
    }
    const qty = num(g.qty)
    const n = qty !== null && Number.isInteger(qty) && qty > 1 ? Math.min(qty, MAX_COPIES) : 1
    const rows = Array.from({ length: n }, (_, i) => (i === 0 ? row : { ...row, id: uid() }))
    copiesOf.set(row.id, rows.map((r) => r.id))
    return rows
  })

  // A session only keeps what still exists.
  const rs = isObj(raw.session) ? raw.session : {}
  const session: Session = {
    ...emptySession(),
    giftIds: [...new Set((Array.isArray(rs.giftIds) ? rs.giftIds : []).flatMap((x) => (typeof x === 'string' ? (copiesOf.get(x) ?? []) : [])))],
    occasion: rs.occasion === 'any' || (typeof rs.occasion === 'string' && occasionIds.has(rs.occasion)) ? (rs.occasion as string) : '',
    paperId: typeof rs.paperId === 'string' && ids.has(rs.paperId) ? rs.paperId : '',
  }

  return {
    version: 1,
    unit: raw.unit === 'cm' ? 'cm' : 'in',
    allowRotation: raw.allowRotation !== false,
    occasions,
    seam: 'seam' in raw ? num(raw.seam) : d.seam,
    margin: 'margin' in raw ? num(raw.margin) : d.margin,
    minUsable: 'minUsable' in raw ? num(raw.minUsable) : d.minUsable,
    gifts,
    papers,
    session,
  }
}

export const serializeState = (s: AppState): string => JSON.stringify(s)

type Store = Pick<Storage, 'getItem' | 'setItem'>

export function loadState(store: Store | undefined = globalThis.localStorage): AppState {
  try {
    return parseState(store?.getItem(STORAGE_KEY) ?? null) ?? defaultState()
  } catch {
    return defaultState() // storage blocked (private mode, policy)
  }
}

/** Returns false if the browser refused the write (quota, private mode). */
export function saveState(s: AppState, store: Store | undefined = globalThis.localStorage): boolean {
  try {
    store?.setItem(STORAGE_KEY, serializeState(s))
    return !!store
  } catch {
    return false
  }
}
