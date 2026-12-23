import type { LookupKey } from './types'

export type ParseResult = { ok: true; key: LookupKey } | { ok: false; message: string }

const HELP = 'Enter a LEGO set number such as 75192 or 75192-1.'

/**
 * Read a LEGO set number: 3 to 7 digits with an optional "-variant", which
 * defaults to 1. Never throws.
 */
export function parseLookupInput(raw: string): ParseResult {
  const set = /^(\d{3,7})(?:-(\d{1,2}))?$/.exec(raw.trim())
  if (!set) return { ok: false, message: HELP }
  const setNumber = `${set[1]}-${set[2] ?? '1'}`
  return { ok: true, key: { kind: 'lego', setNumber, cacheKey: `lego:${setNumber}` } }
}
