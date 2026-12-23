import type { LookupKey } from './types'

/** GTIN check digit test for 8, 12, 13 or 14 digit codes. */
export function gtinValid(digits: string): boolean {
  if (!/^\d+$/.test(digits) || ![8, 12, 13, 14].includes(digits.length)) return false
  const n = digits.length
  let sum = 0
  for (let i = n - 2; i >= 0; i--) sum += Number(digits[i]) * ((n - 2 - i) % 2 === 0 ? 3 : 1)
  return (10 - (sum % 10)) % 10 === Number(digits[n - 1])
}

export type ParseResult = { ok: true; key: LookupKey } | { ok: false; message: string }

const HELP = 'Enter a barcode (12-digit UPC-A or 13-digit EAN-13) or a LEGO set number such as 75192-1.'

/**
 * Work out what the user typed. 12 and 13 digit numbers are barcodes and must
 * pass the check digit; 3 to 7 digit numbers (optionally with a "-variant") are
 * LEGO set numbers. Never throws.
 */
export function parseLookupInput(raw: string): ParseResult {
  const text = raw.trim()
  if (!text) return { ok: false, message: HELP }

  const set = /^(\d{3,7})(?:-(\d{1,2}))?$/.exec(text)
  if (set) {
    const setNumber = `${set[1]}-${set[2] ?? '1'}`
    return { ok: true, key: { kind: 'lego', setNumber, cacheKey: `lego:${setNumber}` } }
  }

  const digits = text.replace(/[\s-]/g, '')
  if (!/^\d+$/.test(digits)) return { ok: false, message: HELP }
  if (digits.length === 8) return { ok: false, message: 'EAN-8 codes are not supported. ' + HELP }
  if (digits.length !== 12 && digits.length !== 13) return { ok: false, message: HELP }
  if (!gtinValid(digits)) return { ok: false, message: 'That barcode has an invalid check digit. Check for a mistyped digit.' }

  const ean13 = digits.length === 12 ? `0${digits}` : digits
  return { ok: true, key: { kind: 'barcode', ean13, cacheKey: `gtin:${ean13}` } }
}

/** The 12-digit UPC-A form of an EAN-13, when it has one. */
export const upcOf = (ean13: string): string | undefined => (ean13.startsWith('0') ? ean13.slice(1) : undefined)
