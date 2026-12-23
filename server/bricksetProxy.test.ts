import { describe, expect, it } from 'vitest'
import { handleBricksetRequest } from './bricksetProxy'

const post = (body: unknown) => ({ method: 'POST', bodyText: typeof body === 'string' ? body : JSON.stringify(body) })
const upstream = (text: string, status = 200) => {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(text, { status })
  }) as unknown as typeof fetch
  return { calls, fetchImpl }
}

describe('handleBricksetRequest', () => {
  it('forwards a validated set number to Brickset with the server key', async () => {
    const u = upstream('{"status":"success","matches":1,"sets":[]}')
    const r = await handleBricksetRequest(post({ setNumber: '75192-1' }), { envKey: 'SECRET', fetchImpl: u.fetchImpl })
    expect(r.status).toBe(200)
    expect(u.calls).toHaveLength(1)
    expect(u.calls[0]!.url).toBe('https://brickset.com/api/v3.asmx/getSets')
    const form = u.calls[0]!.init.body as URLSearchParams
    expect(form.get('apiKey')).toBe('SECRET')
    expect(JSON.parse(form.get('params')!)).toEqual({ setNumber: '75192-1' })
  })

  it('prefers the server key over one sent by the page, and falls back to the page key', async () => {
    const a = upstream('{}')
    await handleBricksetRequest(post({ setNumber: '75192-1', apiKey: 'PAGE' }), { envKey: 'SERVER', fetchImpl: a.fetchImpl })
    expect((a.calls[0]!.init.body as URLSearchParams).get('apiKey')).toBe('SERVER')
    const b = upstream('{}')
    await handleBricksetRequest(post({ setNumber: '75192-1', apiKey: ' PAGE ' }), { envKey: '', fetchImpl: b.fetchImpl })
    expect((b.calls[0]!.init.body as URLSearchParams).get('apiKey')).toBe('PAGE')
  })

  it('refuses without calling Brickset when there is no key', async () => {
    const u = upstream('{}')
    const r = await handleBricksetRequest(post({ setNumber: '75192-1' }), { envKey: ' ', fetchImpl: u.fetchImpl })
    expect(r.status).toBe(401)
    expect(r.body).toMatch(/No Brickset API key/)
    expect(u.calls).toHaveLength(0)
  })

  it('rejects anything that is not a plain POST of a valid set number', async () => {
    const u = upstream('{}')
    const o = { envKey: 'K', fetchImpl: u.fetchImpl }
    expect((await handleBricksetRequest({ method: 'GET', bodyText: '' }, o)).status).toBe(405)
    expect((await handleBricksetRequest(post('not json'), o)).status).toBe(400)
    for (const bad of ['75192', '../x', '75192-1; drop', '', 12345, null, '{"a":1}'])
      expect((await handleBricksetRequest(post({ setNumber: bad }), o)).status, String(bad)).toBe(400)
    expect(u.calls).toHaveLength(0)
  })

  it('never echoes the key, and passes upstream status and body through', async () => {
    const u = upstream('{"status":"error","message":"bad key SECRET"}', 200)
    const r = await handleBricksetRequest(post({ setNumber: '75192-1' }), { envKey: 'SECRET', fetchImpl: u.fetchImpl })
    expect(r.body).not.toContain('SECRET')
    expect(r.body).toContain('<key>')
    const blocked = upstream('<html>Cloudflare', 403)
    const b = await handleBricksetRequest(post({ setNumber: '75192-1' }), { envKey: 'K', fetchImpl: blocked.fetchImpl })
    expect(b.status).toBe(403)
  })

  it('reports an unreachable Brickset as 502 without throwing', async () => {
    const down = (async () => { throw new Error('ENOTFOUND') }) as unknown as typeof fetch
    const r = await handleBricksetRequest(post({ setNumber: '75192-1' }), { envKey: 'K', fetchImpl: down })
    expect(r.status).toBe(502)
  })
})
