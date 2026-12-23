import type { LookupKey } from './types'

export type ParseResult = { ok: true; key: LookupKey } | { ok: false; message: string }

const HELP = 'Enter a LEGO set number such as 75192 or 75192-1, or the barcode number from the box (12 or 13 digits).'

/** The GS1 check digit is right: the same rule for EAN-8, UPC-A, EAN-13 and GTIN-14. */
export function validCheckDigit(code: string): boolean {
  const digits = [...code].map(Number)
  const check = digits.pop()!
  // Weights 3, 1, 3, 1... counting from the digit next to the check digit.
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === check
}

/**
 * Read a LEGO set number (3 to 7 digits with an optional "-variant", which
 * defaults to 1) or a retail barcode (8, 12, 13 or 14 digits; spaces allowed,
 * as printed under the bars). The two never overlap in length. Never throws.
 */
export function parseLookupInput(raw: string): ParseResult {
  const text = raw.trim()
  const set = /^(\d{3,7})(?:-(\d{1,2}))?$/.exec(text)
  if (set) {
    const setNumber = `${set[1]}-${set[2] ?? '1'}`
    return { ok: true, key: { kind: 'lego', setNumber, cacheKey: `lego:${setNumber}` } }
  }
  const code = text.replace(/\s+/g, '')
  if (/^(\d{8}|\d{12,14})$/.test(code)) {
    if (!validCheckDigit(code)) return { ok: false, message: 'That barcode number has a typo: its last digit does not match. Check it against the box.' }
    // One cache entry per product however it was typed: UPC-A 012345678905 and EAN-13 0012345678905 are the same.
    return { ok: true, key: { kind: 'barcode', code, cacheKey: `gtin:${code.padStart(14, '0')}` } }
  }
  return { ok: false, message: HELP }
}
