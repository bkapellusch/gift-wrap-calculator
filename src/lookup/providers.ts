import { createBricksetProvider } from './brickset'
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
 * Lookup sources, tried in order. Brickset is called directly from the browser
 * with the user's own key, which lives only in this browser's storage and is
 * never part of the app's source or build. If this app is ever hosted for other
 * people, each person must use their own key, or lookups should move behind a
 * server (see docs/provider-research.md).
 */
export function buildProviders(getBricksetKey: () => string): ProductProvider[] {
  return [createBricksetProvider(getBricksetKey)]
}
