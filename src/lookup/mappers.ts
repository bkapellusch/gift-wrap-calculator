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
