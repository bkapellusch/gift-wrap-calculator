import { createBricksetProvider } from './brickset'
import { createUpcitemdbProvider } from './upcitemdb'
import type { ProductProvider } from './types'

export const BRICKSET_KEY_STORE = 'gift-wrap-calculator:brickset-key'

type Store = Pick<Storage, 'getItem' | 'setItem'>

export function loadBricksetKey(store: Store | undefined = globalThis.localStorage): string {
  try {
    return store?.getItem(BRICKSET_KEY_STORE) ?? ''
  } catch {
    return ''
  }
}

export function saveBricksetKey(key: string, store: Store | undefined = globalThis.localStorage): boolean {
  try {
    store?.setItem(BRICKSET_KEY_STORE, key.trim())
    return !!store
  } catch {
    return false
  }
}

/**
 * Lookup sources, tried in order; each answers only the kind of code it knows.
 * Brickset takes LEGO set numbers, UPCitemdb takes barcodes. Both are reached
 * through this app's own server (see docs/provider-research.md).
 */
export function buildProviders(getBricksetKey: () => string): ProductProvider[] {
  return [createBricksetProvider(getBricksetKey), createUpcitemdbProvider()]
}
