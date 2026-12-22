/** All engine math uses millimetres internally. Convert only at the UI boundary. */
export type Unit = 'in' | 'cm' | 'mm'

const MM_PER_UNIT: Record<Unit, number> = { in: 25.4, cm: 10, mm: 1 }

export function toMm(value: number, unit: Unit): number {
  return value * MM_PER_UNIT[unit]
}

export function fromMm(valueMm: number, unit: Unit): number {
  return valueMm / MM_PER_UNIT[unit]
}

export function convert(value: number, from: Unit, to: Unit): number {
  return fromMm(toMm(value, from), to)
}

/** Round for display only. Never feed rounded values back into calculations. */
export function formatLength(valueMm: number, unit: Unit, decimals = 2): string {
  return `${fromMm(valueMm, unit).toFixed(decimals)} ${unit}`
}
