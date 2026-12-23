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

  it('draws a faint dashed grid line every inch inside the used paper, not on its edges', async () => {
    const html = await render() // 60 in wide, 17 in used
    const d = html.match(/<path class="grid" d="([^"]*)"/)![1]!
    expect(d.match(/V/g)).toHaveLength(59) // vertical lines at 1..59 in
    expect(d.match(/H/g)).toHaveLength(16) // horizontal lines at 1..16 in
    expect(html).toMatch(/class="grid"[^>]*stroke-dasharray/)
    expect(html).toContain('Faint dashed lines mark every inch')
  })

  it('spaces the grid by centimeter when working in centimeters', async () => {
    const html = await renderToString(createSSRApp(CuttingDiagram, { layout: optimize(gifts, [roll], allow), gifts, unit: 'cm' }))
    const d = html.match(/<path class="grid" d="([^"]*)"/)![1]!
    expect(d.match(/V/g)).toHaveLength(Math.ceil(toMm(60, 'in') / 10) - 1)
    expect(html).toContain('every centimeter')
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
