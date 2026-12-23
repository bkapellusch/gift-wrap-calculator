/** Where a measurement came from. */
export type Source = 'manual' | 'brickset' | 'bricklink' | 'upcitemdb'

/**
 * How far to trust it. 'verified' means a person checked it against the real box.
 * Provider data is never 'verified' until a person confirms it.
 */
export type Confidence = 'verified' | 'high' | 'medium' | 'low'

/** Outer retail packaging, in millimetres. Axis labels are irrelevant: the engine tries every orientation. */
export interface Dimensions {
  lengthMm: number
  widthMm: number
  heightMm: number
}

export interface Product {
  /** Cache key, for example "lego:75192-1". */
  key: string
  name: string
  dims: Dimensions
  source: Source
  confidence: Confidence
  /** ISO timestamp of when this was fetched or entered. */
  retrievedAt: string
  /** A person entered or confirmed these dimensions. Provider data never overwrites such an entry. */
  userVerified: boolean
}

export type LookupKey =
  | { kind: 'lego'; setNumber: string; cacheKey: string }
  /** A retail barcode (UPC-A, EAN-13, EAN-8 or GTIN-14), digits only, check digit already verified. */
  | { kind: 'barcode'; code: string; cacheKey: string }

export type ProviderResult =
  | { status: 'found'; name: string; dims?: Dimensions; confidence: Confidence }
  | { status: 'not-found' }
  | { status: 'rate-limited'; message?: string }
  | { status: 'unavailable'; message?: string }

/** A source of product data. Implementations talk to a server-side proxy, never directly with secret keys. */
export interface ProductProvider {
  id: Source
  supports(kind: LookupKey['kind']): boolean
  lookup(key: LookupKey): Promise<ProviderResult>
}

export const validDims = (d: Dimensions | undefined): d is Dimensions =>
  !!d && [d.lengthMm, d.widthMm, d.heightMm].every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)
