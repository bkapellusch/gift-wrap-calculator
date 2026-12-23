/**
 * Photos of paper patterns, kept apart from the main saved state so that typing
 * in a table does not re-save every image. Each photo is shrunk to a small JPEG
 * data URL, keyed by paper id.
 */
export const PHOTOS_KEY = 'gift-wrap-calculator:photos'
export const MAX_EDGE_PX = 600
const JPEG_PREFIX = 'data:image/jpeg;base64,'

export type Photos = Record<string, string>

/** Scale a size down to fit within `max` on its longer edge, never up. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Rebuild the photos from stored text, dropping anything that is not one of our JPEGs. */
export function parsePhotos(text: string | null): Photos {
  if (!text) return {}
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return {}
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const out: Photos = {}
  for (const [id, url] of Object.entries(raw)) if (typeof url === 'string' && url.startsWith(JPEG_PREFIX)) out[id] = url
  return out
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

export function loadPhotos(store: Store | undefined = globalThis.localStorage): Photos {
  try {
    return parsePhotos(store?.getItem(PHOTOS_KEY) ?? null)
  } catch {
    return {}
  }
}

/** Returns false if the browser refused the write (usually: storage is full). */
export function savePhotos(photos: Photos, store: Store | undefined = globalThis.localStorage): boolean {
  try {
    store?.setItem(PHOTOS_KEY, JSON.stringify(photos))
    return !!store
  } catch {
    return false
  }
}

/** Decode an image file and return it as a small JPEG data URL. Throws if the file is not an image the browser can read. */
export async function shrinkImage(file: Blob, maxEdge = MAX_EDGE_PX): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxEdge)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas unavailable')
    ctx.fillStyle = '#fff' // JPEG has no transparency
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally {
    bitmap.close()
  }
}
