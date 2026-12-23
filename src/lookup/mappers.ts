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

const UNIT_WORDS: [RegExp, Unit][] = [
  [/\b(inches|inch|in)\b|"/i, 'in'],
  [/\b(centimeters?|centimetres?|cm)\b/i, 'cm'],
  [/\b(millimeters?|millimetres?|mm)\b/i, 'mm'],
]

/**
 * Read a free-text size such as "8 X 1X 1 inches" or "20 x 15 x 5 cm". Only
 * exactly three positive numbers in one recognised unit count; anything less
 * clear gives undefined rather than a guess.
 */
export function parseDimensionText(text: unknown): Dimensions | undefined {
  if (typeof text !== 'string') return undefined
  const units = UNIT_WORDS.filter(([re]) => re.test(text)).map(([, u]) => u)
  if (units.length !== 1) return undefined
  const nums = (text.match(/\d+(?:\.\d+)?|\.\d+/g) ?? []).map(Number)
  if (nums.length !== 3 || !nums.every((n) => n > 0)) return undefined
  const [a, b, c] = nums.map((n) => toMm(n, units[0]!)) as [number, number, number]
  return { lengthMm: a, widthMm: b, heightMm: c }
}

/**
 * Map the first item of a UPCitemdb lookup. Its `dimension` is free text from
 * shopping listings and may be the product rather than its box, so it is only
 * ever 'low' confidence.
 */
export function upcItemToResult(item: unknown): ProviderResult {
  if (!isObj(item) || typeof item.title !== 'string' || !item.title.trim()) return { status: 'not-found' }
  const dims = parseDimensionText(item.dimension)
  return dims ? { status: 'found', name: item.title.trim(), dims, confidence: 'low' } : { status: 'found', name: item.title.trim(), confidence: 'low' }
}
