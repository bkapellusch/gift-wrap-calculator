import { describe, expect, it } from 'vitest'
import { handleUpcitemdbRequest } from './upcitemdbProxy'

const post = (body: unknown) => ({ method: 'POST', bodyText: typeof body === 'string' ? body : JSON.stringify(body) })
const upstream = (text: string, status = 200) => {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(text, { status })
  }) as unknown as typeof fetch
  return { calls, fetchImpl }
}

describe('handleUpcitemdbRequest', () => {
  it('forwards a barcode to the free UPCitemdb lookup and passes the reply through', async () => {
    const u = upstream('{"code":"OK","total":1,"items":[]}')
    const r = await handleUpcitemdbRequest(post({ code: '4002293401102' }), { fetchImpl: u.fetchImpl })
    expect(u.calls[0]!.url).toBe('https://api.upcitemdb.com/prod/trial/lookup?upc=4002293401102')
    expect(r).toEqual({ status: 200, body: '{"code":"OK","total":1,"items":[]}' })
  })

  it('passes UPCitemdb error statuses through, for the page to explain', async () => {
    const u = upstream('{"code":"EXCEED_LIMIT"}', 429)
    expect((await handleUpcitemdbRequest(post({ code: '4002293401102' }), { fetchImpl: u.fetchImpl })).status).toBe(429)
  })

  it('refuses anything but a POSTed barcode, without calling out', async () => {
    const u = upstream('{}')
    for (const req of [
      { method: 'GET', bodyText: '' },
      post('not json'),
      post({}),
      post({ code: '75192' }),
      post({ code: '4002293401102&x=1' }),
      post({ code: 4002293401102 }),
    ])
      expect((await handleUpcitemdbRequest(req, { fetchImpl: u.fetchImpl })).status).toBeGreaterThanOrEqual(400)
    expect(u.calls).toHaveLength(0)
  })

  it('reports an unreachable UPCitemdb as a 502', async () => {
    const fetchImpl = (async () => { throw new Error('offline') }) as unknown as typeof fetch
    expect((await handleUpcitemdbRequest(post({ code: '4002293401102' }), { fetchImpl })).status).toBe(502)
  })
})
