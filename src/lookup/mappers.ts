import { toMm, type Unit } from '../engine/units'
import type { Dimensions, ProviderResult } from './types'

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const pos = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/**
 * Map one set from Brickset's getSets response. Only the packaging `dimensions`
 * object is used, never `modelDimensions` (the built model). Brickset does not
 * document the unit, so the caller states the unit to assume (default cm) and
 * the result is only 'medium' confidence until someone checks it against a real box.
 */
export function bricksetSetToResult(set: unknown, assumedUnit: Extract<Unit, 'cm' | 'in'> = 'cm'): ProviderResult {
  if (!isObj(set) || typeof set.name !== 'string') return { status: 'not-found' }
  const name = typeof set.number === 'string' ? `${set.name} (${set.number}${set.numberVariant ? '-' + set.numberVariant : ''})` : set.name
  const d = set.dimensions
  if (isObj(d) && pos(d.height) && pos(d.width) && pos(d.depth)) {
    const dims: Dimensions = {
      lengthMm: toMm(d.depth, assumedUnit),
      widthMm: toMm(d.width, assumedUnit),
      heightMm: toMm(d.height, assumedUnit),
    }
    return { status: 'found', name, dims, confidence: 'medium' }
  }
  return { status: 'found', name, confidence: 'medium' }
}

/**
 * Parse free-form text such as "9.4 x 7.2 x 1.9 inches" or `12" x 8" x 4"`.
 * The unit must be written next to the numbers: without one the size is
 * ambiguous and undefined is returned rather than a guess.
 */
export function parseDimensionString(text: string): Dimensions | undefined {
  const m = /(\d+(?:\.\d+)?)\s*(in(?:ch(?:es)?)?\b|"|cm\b|mm\b)?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(in(?:ch(?:es)?)?\b|"|cm\b|mm\b)?\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)\s*(in(?:ch(?:es)?)?\b|"|cm\b|mm\b)?/i.exec(
    text,
  )
  if (!m) return undefined
  const units = [m[2], m[4], m[6]].filter((u): u is string => !!u).map((u) => u.toLowerCase())
  if (units.length === 0) return undefined
  const kinds = new Set(units.map((u) => (u.startsWith('in') || u === '"' ? 'in' : u)))
  if (kinds.size !== 1) return undefined
  const unit = [...kinds][0] as Unit
  const [a, b, c] = [Number(m[1]), Number(m[3]), Number(m[5])]
  if (![a, b, c].every(pos)) return undefined
  return { lengthMm: toMm(a, unit), widthMm: toMm(b, unit), heightMm: toMm(c, unit) }
}

/**
 * Map one item from UPCitemdb. Its `dimension` field is an unstructured string
 * that describes the product, not necessarily its retail packaging, so any size
 * found is 'low' confidence.
 */
export function upcitemdbItemToResult(item: unknown): ProviderResult {
  if (!isObj(item) || typeof item.title !== 'string') return { status: 'not-found' }
  const dims = typeof item.dimension === 'string' ? parseDimensionString(item.dimension) : undefined
  return { status: 'found', name: item.title, dims, confidence: 'low' }
}
