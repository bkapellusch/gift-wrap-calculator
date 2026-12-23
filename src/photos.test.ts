import { describe, expect, it } from 'vitest'
import { fitWithin, loadPhotos, parsePhotos, PHOTOS_KEY, savePhotos } from './photos'

const jpeg = 'data:image/jpeg;base64,AAAA'

describe('fitWithin', () => {
  it('shrinks the longer edge to the limit and keeps the proportions', () => {
    expect(fitWithin(3000, 1500, 600)).toEqual({ width: 600, height: 300 })
    expect(fitWithin(1000, 4000, 600)).toEqual({ width: 150, height: 600 })
  })
  it('never enlarges, and never returns zero', () => {
    expect(fitWithin(200, 100, 600)).toEqual({ width: 200, height: 100 })
    expect(fitWithin(10000, 1, 600)).toEqual({ width: 600, height: 1 })
  })
})

describe('photo storage', () => {
  it('keeps our JPEGs and drops everything else', () => {
    const text = JSON.stringify({ a: jpeg, b: 'data:image/svg+xml;base64,AAAA', c: 5, d: 'http://example.com/x.jpg' })
    expect(parsePhotos(text)).toEqual({ a: jpeg })
  })
  it('treats missing, corrupt or wrongly shaped text as no photos', () => {
    expect(parsePhotos(null)).toEqual({})
    expect(parsePhotos('{nope')).toEqual({})
    expect(parsePhotos('[]')).toEqual({})
  })
  it('round-trips through a store and reports a refused write', () => {
    const m = new Map<string, string>()
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
    expect(savePhotos({ a: jpeg }, store)).toBe(true)
    expect(m.has(PHOTOS_KEY)).toBe(true)
    expect(loadPhotos(store)).toEqual({ a: jpeg })
    const full = { getItem: () => null, setItem: () => { throw new Error('quota') } }
    expect(savePhotos({ a: jpeg }, full)).toBe(false)
  })
})
