import { renderToString } from 'vue/server-renderer'
import { createSSRApp } from 'vue'
import { describe, expect, it } from 'vitest'
import CuttingDiagram from './CuttingDiagram.vue'
import { optimize } from './engine/optimizer'
import type { Allowances, Gift, Roll } from './engine/types'
import { toMm } from './engine/units'

const allow: Allowances = { seamOverlapMm: toMm(1, 'in'), endMarginMm: toMm(0.5, 'in') }
const gifts: Gift[] = [
  { name: 'Book', quantity: 2, box: { lengthMm: toMm(12, 'in'), widthMm: toMm(8, 'in'), heightMm: toMm(4, 'in') } },
]
const roll: Roll = { id: 'r', name: 'Red', widthMm: toMm(60, 'in'), lengthMm: toMm(300, 'in') }

const render = (layoutGifts = gifts, rolls = [roll]) =>
  renderToString(
    createSSRApp(CuttingDiagram, { layout: optimize(layoutGifts, rolls, allow), gifts: layoutGifts, unit: 'in' }),
  )

describe('CuttingDiagram', () => {
  it('draws one rect per sheet plus the roll, with dimensions and instructions', async () => {
    const html = await render()
    expect(html).toContain('Cutting diagram for Red')
    expect(html.match(/<rect/g)!.length).toBeGreaterThanOrEqual(3 + 1) // roll + tail + 2 sheets
    expect(html).toContain('Book #1')
    expect(html).toContain('Book #2')
    expect(html).toContain('25 × 17')
    expect(html).toContain('60 in')
    expect(html).toContain('Cut straight across the full roll width at 17 in')
    expect(html).toContain('25, 50 in from the left edge')
  })

  it('numbers separate gifts that share a name, and leaves a unique name unnumbered', async () => {
    const box = { lengthMm: toMm(5, 'in'), widthMm: toMm(4, 'in'), heightMm: toMm(1, 'in') }
    const html = await render([
      { name: 'Socks', quantity: 1, box },
      { name: 'Mug', quantity: 1, box },
      { name: 'Socks', quantity: 1, box },
    ])
    expect(html).toContain('Socks #1')
    expect(html).toContain('Socks #2')
    expect(html).toContain('>Mug<')
    expect(html).not.toContain('Mug #')
  })

  it('skips rolls that have no sheets', async () => {
    const html = await render(gifts, [roll, { ...roll, id: 'spare', name: 'Spare' }])
    expect(html).not.toContain('Cutting diagram for Spare')
  })

  it('renders nothing when nothing could be placed', async () => {
    const html = await render([{ ...gifts[0]!, box: { lengthMm: toMm(90, 'in'), widthMm: toMm(80, 'in'), heightMm: toMm(70, 'in') } }])
    expect(html).not.toContain('<svg')
  })
})
