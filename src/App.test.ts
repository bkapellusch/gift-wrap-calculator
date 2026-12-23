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
    expect(html).toContain('All (1)') // the category filter, counting the one default roll
    expect(html).toContain('Other (1)')
  })
})

describe('App row notes', () => {
  it('shows a gift note and an ignored-row warning on their own full-width lines under the row', async () => {
    const state = defaultState()
    state.gifts = [
      { id: 'a', name: 'Sentry', l: 2.4, w: 10.31, h: 7.52, qty: 1, allowed: [], code: 'lego:75000-1', note: 'Box size from Brickset, medium confidence.' },
      { id: 'b', name: 'Broken', l: null, w: 5, h: 5, qty: 1, allowed: [], code: '', note: '' },
      { id: 'c', name: 'Plain', l: 5, w: 5, h: 5, qty: 1, allowed: [], code: '', note: '' },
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
