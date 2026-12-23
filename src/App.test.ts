import PrimeVue from 'primevue/config'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describe, expect, it } from 'vitest'
import App from './App.vue'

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
  })
})
