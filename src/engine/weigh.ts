export interface WeighInput {
  /** A single-layer sample cut from the paper: its size and weight. */
  sampleWidthMm: number
  sampleLengthMm: number
  sampleGrams: number
  /** The partly used roll on the scale, core included, and the empty core on its own. */
  rollGrams: number
  coreGrams: number
  rollWidthMm: number
  /** Smallest step the scale shows, in grams. Every reading is only known to within half a step. Default 1. */
  scaleStepGrams?: number
  /** How closely the sample was measured, in mm per side. Default 1. */
  measureToleranceMm?: number
}

export type WeighResult =
  | {
      ok: true
      lengthMm: number
      /** Worst case with every reading at the edge of what the scale and ruler allow. */
      lowMm: number
      highMm: number
      /** Weight of the paper per square metre, in grams. */
      gsm: number
      paperGrams: number
      /** Half the range as a fraction of the estimate. */
      relUncertainty: number
      warnings: string[]
    }
  | { ok: false; message: string }

const pos = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/**
 * Estimate how much paper is left on a roll by weighing it. The sample gives the
 * paper's weight per area; the roll's weight minus its core is the paper's weight;
 * area divided by roll width is length.
 *
 * length = (roll - core) × sampleArea / (sampleWeight × rollWidth)
 *
 * The range is interval arithmetic over the scale's rounding and the sample
 * measurement, so it is a worst case, not a statistical guess. It does not cover
 * paper that varies in weight along the roll, tape on the sample, or a core that
 * is not the same as the one weighed.
 */
export function estimateRollLength(input: WeighInput): WeighResult {
  const { sampleWidthMm: w, sampleLengthMm: l, sampleGrams: ms, rollGrams, coreGrams, rollWidthMm: W } = input
  const step = input.scaleStepGrams ?? 1
  const tol = input.measureToleranceMm ?? 1

  if (!pos(W)) return { ok: false, message: 'The roll needs a width above zero.' }
  if (!pos(w) || !pos(l)) return { ok: false, message: 'Enter the sample width and length.' }
  if (!pos(ms)) return { ok: false, message: 'Enter the sample weight.' }
  if (!pos(rollGrams)) return { ok: false, message: 'Enter the roll weight.' }
  if (!(typeof coreGrams === 'number' && Number.isFinite(coreGrams) && coreGrams >= 0))
    return { ok: false, message: 'Enter the core weight, or 0 if you are not sure.' }
  if (!(typeof step === 'number' && Number.isFinite(step) && step >= 0)) return { ok: false, message: 'The scale step must be zero or more.' }
  if (w <= tol || l <= tol) return { ok: false, message: 'The sample is too small to measure reliably.' }

  const paperGrams = rollGrams - coreGrams
  if (paperGrams <= 0) return { ok: false, message: 'The roll weighs no more than its core, so there is no paper left to measure.' }
  const half = step / 2
  if (ms - half <= 0) return { ok: false, message: 'The sample weighs less than the scale can resolve. Weigh a larger piece or several layers stacked.' }

  const area = w * l
  const length = (paperGrams * area) / (ms * W)

  const paperLo = Math.max(0, paperGrams - step) // two readings, each off by up to half a step
  const paperHi = paperGrams + step
  const areaLo = (w - tol) * (l - tol)
  const areaHi = (w + tol) * (l + tol)
  const lowMm = (paperLo * areaLo) / ((ms + half) * W)
  const highMm = (paperHi * areaHi) / ((ms - half) * W)
  const rel = (highMm - lowMm) / (2 * length)

  const warnings: string[] = []
  if (rel > 0.1)
    warnings.push(
      `This is only good to about ±${Math.round(rel * 100)}%. A bigger sample (or several layers stacked), or a scale with finer steps, would tighten it.`,
    )
  if (coreGrams === 0) warnings.push('The core weight is 0. Weigh an empty tube, or the estimate will run long.')

  return { ok: true, lengthMm: length, lowMm, highMm, gsm: (ms / area) * 1e6, paperGrams, relUncertainty: rel, warnings }
}
