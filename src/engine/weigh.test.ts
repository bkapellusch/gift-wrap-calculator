import { describe, expect, it } from 'vitest'
import { estimateRollLength, type WeighInput } from './weigh'

// 80 g/m² paper on a 762 mm (30 in) wide roll, 10 m long, on a 100 g core.
// Sample 200 x 300 mm = 0.06 m² weighs 4.8 g. Paper on the roll: 0.762 m x 10 m x 80 = 609.6 g.
const base: WeighInput = {
  sampleWidthMm: 200,
  sampleLengthMm: 300,
  sampleGrams: 4.8,
  rollGrams: 709.6,
  coreGrams: 100,
  rollWidthMm: 762,
  scaleStepGrams: 0,
  measureToleranceMm: 0,
}
const ok = (i: WeighInput) => {
  const r = estimateRollLength(i)
  if (!r.ok) throw new Error(r.message)
  return r
}

describe('estimateRollLength', () => {
  it('recovers the true length with a perfect scale', () => {
    const r = ok(base)
    expect(r.lengthMm).toBeCloseTo(10_000, 3)
    expect(r.gsm).toBeCloseTo(80, 6)
    expect(r.paperGrams).toBeCloseTo(609.6, 6)
    expect(r.lowMm).toBeCloseTo(r.lengthMm, 6)
    expect(r.highMm).toBeCloseTo(r.lengthMm, 6)
    expect(r.relUncertainty).toBeCloseTo(0, 9)
  })

  it('brackets the true length when readings are rounded to the scale step', () => {
    const step = 1
    // Round each reading the way a real scale would, in every combination of up and down.
    for (const ds of [-0.5, 0, 0.5])
      for (const dr of [-0.5, 0, 0.5])
        for (const dc of [-0.5, 0, 0.5]) {
          const r = ok({
            ...base,
            sampleGrams: 4.8 + ds,
            rollGrams: 709.6 + dr,
            coreGrams: 100 + dc,
            scaleStepGrams: step,
          })
          // Not every combination is a legal rounding of the true weights, but legal ones must be inside.
          if (Math.abs(ds) <= 0.5 && Math.abs(dr - dc) <= 1) {
            expect(r.lowMm).toBeLessThanOrEqual(10_000 + 1e-6)
            expect(r.highMm).toBeGreaterThanOrEqual(10_000 - 1e-6)
          }
        }
  })

  it('widens the range as the sample gets lighter relative to the scale step', () => {
    const heavy = ok({ ...base, sampleWidthMm: 600, sampleLengthMm: 900, sampleGrams: 43.2, scaleStepGrams: 1 })
    const light = ok({ ...base, scaleStepGrams: 1 })
    expect(light.relUncertainty).toBeGreaterThan(heavy.relUncertainty)
  })

  it('warns when the estimate is loose and when the core weight is zero', () => {
    const r = ok({ ...base, scaleStepGrams: 1, coreGrams: 0, rollGrams: 609.6 })
    expect(r.warnings.join(' ')).toMatch(/only good to about ±\d+%/)
    expect(r.warnings.join(' ')).toMatch(/core weight is 0/)
    expect(ok({ ...base, scaleStepGrams: 0.01 }).warnings).toEqual([])
  })

  it('scales with roll width, sample weight and paper weight in the right directions', () => {
    expect(ok({ ...base, rollWidthMm: 381 }).lengthMm).toBeCloseTo(20_000, 3) // half as wide: twice as long
    expect(ok({ ...base, sampleGrams: 9.6 }).lengthMm).toBeCloseTo(5_000, 3) // twice as heavy paper: half as long
    expect(ok({ ...base, rollGrams: 409.6 }).lengthMm).toBeCloseTo(5_000 * (309.6 / 304.8), 3) // less paper on the roll
  })

  it('reports clear errors for unusable input', () => {
    const msg = (i: Partial<WeighInput>) => {
      const r = estimateRollLength({ ...base, ...i })
      return r.ok ? 'ok' : r.message
    }
    expect(msg({ rollWidthMm: 0 })).toMatch(/width/)
    expect(msg({ sampleWidthMm: NaN })).toMatch(/sample width and length/)
    expect(msg({ sampleGrams: 0 })).toMatch(/sample weight/)
    expect(msg({ rollGrams: -1 })).toMatch(/roll weight/)
    expect(msg({ coreGrams: -5 })).toMatch(/core weight/)
    expect(msg({ coreGrams: 800 })).toMatch(/no more than its core/)
    expect(msg({ rollGrams: 100 })).toMatch(/no more than its core/)
    expect(msg({ sampleGrams: 0.4, scaleStepGrams: 1 })).toMatch(/less than the scale can resolve/)
    expect(msg({ sampleWidthMm: 1, measureToleranceMm: 1 })).toMatch(/too small/)
    expect(msg({ scaleStepGrams: -1 })).toMatch(/scale step/)
  })
})
