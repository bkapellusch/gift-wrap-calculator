import PrimeVue from 'primevue/config'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it, vi } from 'vitest'
import App from './App.vue'
import { defaultState } from './model'
import { serializeState } from './storage'

describe('App', () => {
  it('renders the default gift on the default roll with a plan and a diagram', async () => {
    const html = await renderToString(createSSRApp(App).use(PrimeVue))
    expect(html).toContain('Gift Wrap Calculator')
    expect(html).toContain('All placed')
    expect(html).toContain('Cutting diagram for Roll 1')
    expect(html).toContain('I made these cuts')
    expect(html).not.toContain('Internal error')
    expect(html).toContain('aria-label="Settings"') // the gear that opens the settings dialog
    expect(html).not.toContain('Seam overlap') // settings stay hidden until opened
    expect(html).toContain('aria-label="Estimate length by weight"') // each roll gets a weigh button
    expect(html).toContain('aria-label="Add pattern photo"') // and a button to photograph its pattern
    expect(html).toContain('All (1)') // the occasion filter, counting the one default roll
    expect(html).toContain('Other (1)')
  })
})

describe('App row notes', () => {
  it('shows a gift note and an ignored-row warning on their own full-width lines under the row', async () => {
    const state = defaultState()
    state.gifts = [
      { id: 'a', name: 'Sentry', l: 2.4, w: 10.31, h: 7.52, qty: 1, giftee: '', code: 'lego:75000-1', note: 'Box size from Brickset, medium confidence.' },
      { id: 'b', name: 'Broken', l: null, w: 5, h: 5, qty: 1, giftee: '', code: '', note: '' },
      { id: 'c', name: 'Plain', l: 5, w: 5, h: 5, qty: 1, giftee: '', code: '', note: '' },
    ]
    const store = { getItem: () => serializeState(state), setItem: () => undefined }
    vi.stubGlobal('localStorage', store)
    try {
      const html = await renderToString(createSSRApp(App).use(PrimeVue))
      expect(html).toContain('Box size from Brickset, medium confidence.')
      expect(html).toContain('This gift is ignored: needs length, width and height above zero.')
      // The note is no longer inside the name cell, and a plain row gets no extra line.
      expect(html.match(/This gift is ignored/g)).toHaveLength(1)
      expect(html.match(/Box size from Brickset/g)).toHaveLength(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('App session', () => {
  const render = async (state: ReturnType<typeof defaultState>) => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'gift-wrap-calculator:state' ? serializeState(state) : null), setItem: () => undefined })
    try {
      return await renderToString(createSSRApp(App).use(PrimeVue))
    } finally {
      vi.unstubAllGlobals()
    }
  }
  const base = () => {
    const s = defaultState()
    s.gifts = [
      { id: 'g1', name: 'Book', l: 12, w: 8, h: 4, qty: 1, giftee: 'Grandma', code: '', note: '' },
      { id: 'g2', name: 'Puzzle', l: 10, w: 10, h: 3, qty: 1, giftee: 'Sam', code: '', note: '' },
    ]
    const roll = s.papers[0]!
    s.papers = [
      { ...roll, id: 'fresh', name: 'Fresh roll', occasion: 'christmas', length: 300 },
      { ...roll, id: 'nearly', name: 'Nearly done', occasion: 'christmas', length: 40 },
      { ...roll, id: 'bday', name: 'Balloons', occasion: 'birthday', length: 20 },
    ]
    s.session = { giftIds: ['g1', 'g2'], occasion: 'christmas', paperId: '' }
    return s
  }

  it('suggests the paper for the occasion that leaves the least over, and plans on it', async () => {
    const html = await render(base())
    expect(html).toContain('Wrapping session')
    const suggestedAt = html.indexOf('Suggested')
    expect(suggestedAt).toBeGreaterThan(-1)
    // The tag sits in the Nearly done row, before the Fresh roll row.
    expect(html.lastIndexOf('Nearly done', suggestedAt)).toBeGreaterThan(html.lastIndexOf('Fresh roll', suggestedAt))
    expect(html).not.toContain('Balloons</td>') // other occasions are not offered
    expect(html).toContain('All placed')
    expect(html).toContain('Cutting diagram for Nearly done')
    expect(html).toContain('Grandma')
    expect(html).not.toContain('Internal error')
  })

  it('follows a paper picked by hand', async () => {
    const s = base()
    s.session.paperId = 'fresh'
    const html = await render(s)
    expect(html).toContain('Cutting diagram for Fresh roll')
    expect(html).toContain('Use the suggestion')
  })

  it('asks for an occasion before planning', async () => {
    const s = base()
    s.session.occasion = ''
    const html = await render(s)
    expect(html).toContain('Pick an occasion above.')
    expect(html).not.toContain('Cutting diagram for')
  })

  it('says so when no single paper wraps everything', async () => {
    const s = base()
    s.session.occasion = 'birthday'
    const html = await render(s)
    expect(html).toContain('No single paper for Birthday wraps all 2 gifts')
  })
})

describe('App session photos', () => {
  it('shows each paper\'s photo in the paper step', async () => {
    const s = defaultState()
    const roll = s.papers[0]!
    s.papers = [{ ...roll, id: 'withPhoto', name: 'Snowmen', occasion: 'other' }, { ...roll, id: 'noPhoto', name: 'Plain', occasion: 'other' }]
    s.session.occasion = 'other'
    const photo = 'data:image/jpeg;base64,AAAA'
    const stored: Record<string, string> = { 'gift-wrap-calculator:state': serializeState(s), 'gift-wrap-calculator:photos': JSON.stringify({ withPhoto: photo }) }
    vi.stubGlobal('localStorage', { getItem: (k: string) => stored[k] ?? null, setItem: () => undefined })
    try {
      const html = await renderToString(createSSRApp(App).use(PrimeVue))
      const step = html.slice(html.indexOf('3. Paper'), html.indexOf('Results'))
      expect(step).toContain(`src="${photo}"`)
      expect(step.match(/aria-label="View pattern photo"/g)).toHaveLength(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
