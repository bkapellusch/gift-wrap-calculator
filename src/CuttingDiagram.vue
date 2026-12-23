<script setup lang="ts">
import { computed } from 'vue'
import { shelvesOf } from './engine/cuts'
import type { Layout, Placement } from './engine/layout'
import type { Gift } from './engine/types'
import { fromMm, toMm, type Unit } from './engine/units'

const props = defineProps<{ layout: Layout; gifts: Gift[]; unit: Unit }>()

const f = (mm: number) => fromMm(mm, props.unit).toFixed(2).replace(/\.?0+$/, '')
const color = (gi: number) => `hsl(${(gi * 47) % 360} 65% 78%)`
/** Where each gift's boxes start among all boxes with the same name, and how many share that name. */
const numbering = computed(() => {
  const seen = new Map<string, number>()
  const start = props.gifts.map((g) => {
    const n = seen.get(g.name) ?? 0
    seen.set(g.name, n + g.quantity)
    return n
  })
  return { start, total: (name: string) => seen.get(name) ?? 0 }
})
/** A gift's name, numbered only when more than one box has that name. */
const label = (p: Placement) => {
  const name = props.gifts[p.giftIndex]?.name ?? '?'
  const { start, total } = numbering.value
  return total(name) > 1 ? `${name} #${(start[p.giftIndex] ?? 0) + p.unit + 1}` : name
}

/** Text that shrinks to fit the box it sits in. */
const fit = (text: string, w: number, h: number, base: number) =>
  Math.max(0, Math.min(base, w / (text.length * 0.58), h / 2.4))

/**
 * A path of grid lines every `stepMm` across a W × H area offset by (x0, y0),
 * not counting the edges. One path keeps a long roll cheap to draw.
 */
function gridPath(x0: number, y0: number, W: number, H: number, stepMm: number): string {
  const parts: string[] = []
  for (let x = stepMm; x < W - 1e-6; x += stepMm) parts.push(`M${x0 + x} ${y0}V${y0 + H}`)
  for (let y = stepMm; y < H - 1e-6; y += stepMm) parts.push(`M${x0} ${y0 + y}H${x0 + W}`)
  return parts.join('')
}

const rolls = computed(() =>
  props.layout.rolls
    .filter((rl) => rl.placements.length > 0)
    .map((rl) => {
      const W = rl.roll.widthMm
      const H = rl.usedLengthMm
      const base = Math.max(W, H) / 38
      const remaining = rl.roll.lengthMm - H
      const tail = Math.min(remaining, W * 0.4)
      const ml = base * 6
      const mt = base * 4
      const view = { x: 0, y: 0, w: ml + W + base * 2, h: mt + H + (tail > 0 ? tail : 0) + base * 4 }
      const grid = gridPath(ml, mt, W, H, toMm(1, props.unit))
      return { rl, W, H, base, remaining, tail, ml, mt, view, grid, shelves: shelvesOf(rl) }
    }),
)

const steps = (r: (typeof rolls.value)[number]) =>
  r.shelves.map((s, i) => {
    const sheets = s.placements.map((p) => {
      const g = props.gifts[p.giftIndex]
      const o = p.placed.option
      const trim = p.placed.lengthMm < s.heightMm - 1e-6 ? ` Trim it to ${f(p.placed.lengthMm)} long.` : ''
      return {
        key: `${p.giftIndex}:${p.unit}`,
        text:
          `${label(p)}: ${f(p.placed.widthMm)} × ${f(p.placed.lengthMm)} ${props.unit}.${trim} ` +
          `Wrap it around the ${f(o.crossMm)} × ${f(o.depthMm)} ends of the box, ` +
          `with the ${f(o.axialMm)} ${props.unit} side lying along the paper's ` +
          `${p.placed.rotated ? 'width (across the roll)' : 'length (down the roll)'}.`,
      }
    })
    return {
      title: `Strip ${i + 1}`,
      across: `Cut straight across the full roll width at ${f(s.cutAcrossAtMm)} ${props.unit} from the roll start.`,
      along: s.cutsAlongAtMm.length
        ? `Then cut along the strip at ${s.cutsAlongAtMm.map((x) => f(x)).join(', ')} ${props.unit} from the left edge.`
        : 'Cut the strip to size.',
      sheets,
    }
  })
</script>

<template>
  <section v-for="r in rolls" :key="r.rl.roll.id" class="roll">
    <h3>{{ r.rl.roll.name }}: {{ f(r.W) }} wide, {{ f(r.H) }} {{ unit }} used</h3>
    <svg
      :viewBox="`0 0 ${r.view.w} ${r.view.h}`"
      role="img"
      :aria-label="`Cutting diagram for ${r.rl.roll.name}`"
      class="diagram"
    >
      <!-- roll outline -->
      <rect :x="r.ml" :y="r.mt" :width="r.W" :height="r.H" fill="#fff" stroke="#333" :stroke-width="r.base / 10" />
      <!-- reusable tail -->
      <g v-if="r.tail > 0">
        <rect
          :x="r.ml" :y="r.mt + r.H" :width="r.W" :height="r.tail"
          fill="#f1f1f1" stroke="#999" :stroke-width="r.base / 12" :stroke-dasharray="`${r.base / 2} ${r.base / 3}`"
        />
        <text :x="r.ml + r.W / 2" :y="r.mt + r.H + r.tail / 2" text-anchor="middle" dominant-baseline="middle" :font-size="r.base * 0.8" fill="#666">
          {{ f(r.remaining) }} {{ unit }} left on roll{{ r.remaining > r.tail ? ' (not to scale)' : '' }}
        </text>
      </g>
      <!-- sheets -->
      <rect
        v-for="p in r.rl.placements" :key="`r${p.giftIndex}:${p.unit}`"
        :x="r.ml + p.xMm" :y="r.mt + p.yMm" :width="p.placed.widthMm" :height="p.placed.lengthMm"
        :fill="color(p.giftIndex)" stroke="#333" :stroke-width="r.base / 14"
      />
      <!-- faint grid every whole unit, over the sheets but under their labels -->
      <path
        class="grid" :d="r.grid" fill="none" stroke="#000" stroke-opacity="0.18"
        :stroke-width="r.base / 30" :stroke-dasharray="`${r.base / 6} ${r.base / 6}`" aria-hidden="true"
      />
      <g v-for="p in r.rl.placements" :key="`${p.giftIndex}:${p.unit}`">
        <text
          :x="r.ml + p.xMm + p.placed.widthMm / 2" :y="r.mt + p.yMm + p.placed.lengthMm / 2 - r.base * 0.4"
          text-anchor="middle" dominant-baseline="middle"
          :font-size="fit(label(p), p.placed.widthMm, p.placed.lengthMm, r.base)" fill="#111"
        >{{ label(p) }}</text>
        <text
          :x="r.ml + p.xMm + p.placed.widthMm / 2" :y="r.mt + p.yMm + p.placed.lengthMm / 2 + r.base * 0.6"
          text-anchor="middle" dominant-baseline="middle"
          :font-size="fit(`${f(p.placed.widthMm)} × ${f(p.placed.lengthMm)}`, p.placed.widthMm, p.placed.lengthMm, r.base * 0.85)" fill="#333"
        >{{ f(p.placed.widthMm) }} × {{ f(p.placed.lengthMm) }}{{ p.placed.rotated ? ' ↻' : '' }}</text>
      </g>
      <!-- width dimension -->
      <g :stroke="'#333'" :stroke-width="r.base / 14">
        <line :x1="r.ml" :y1="r.mt - r.base * 1.5" :x2="r.ml + r.W" :y2="r.mt - r.base * 1.5" />
        <line :x1="r.ml" :y1="r.mt - r.base * 2" :x2="r.ml" :y2="r.mt - r.base" />
        <line :x1="r.ml + r.W" :y1="r.mt - r.base * 2" :x2="r.ml + r.W" :y2="r.mt - r.base" />
      </g>
      <text :x="r.ml + r.W / 2" :y="r.mt - r.base * 2.2" text-anchor="middle" :font-size="r.base">{{ f(r.W) }} {{ unit }}</text>
      <!-- length dimension -->
      <g :stroke="'#333'" :stroke-width="r.base / 14">
        <line :x1="r.ml - r.base * 1.5" :y1="r.mt" :x2="r.ml - r.base * 1.5" :y2="r.mt + r.H" />
        <line :x1="r.ml - r.base * 2" :y1="r.mt" :x2="r.ml - r.base" :y2="r.mt" />
        <line :x1="r.ml - r.base * 2" :y1="r.mt + r.H" :x2="r.ml - r.base" :y2="r.mt + r.H" />
      </g>
      <text
        :transform="`translate(${r.ml - r.base * 2.3} ${r.mt + r.H / 2}) rotate(-90)`"
        text-anchor="middle" :font-size="r.base"
      >{{ f(r.H) }} {{ unit }}</text>
      <!-- strip cut lines -->
      <line
        v-for="(s, i) in r.shelves" :key="`c${i}`"
        :x1="r.ml - r.base * 0.6" :y1="r.mt + s.cutAcrossAtMm" :x2="r.ml + r.W + r.base * 0.6" :y2="r.mt + s.cutAcrossAtMm"
        stroke="#c0392b" :stroke-width="r.base / 12" :stroke-dasharray="`${r.base / 1.5} ${r.base / 3}`"
      />
    </svg>
    <p class="legend">Dashed red lines are the straight cuts across the roll. Faint dashed lines mark every {{ unit === 'in' ? 'inch' : 'centimeter' }}. ↻ marks a sheet turned so its long way runs across the roll.</p>
    <ol class="steps">
      <li v-for="(s, i) in steps(r)" :key="i">
        <b>{{ s.title }}.</b> {{ s.across }} {{ s.along }}
        <ul>
          <li v-for="x in s.sheets" :key="x.key">{{ x.text }}</li>
        </ul>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.diagram { width: 100%; max-width: 560px; background: #fff; border: 1px solid #ddd; }
.legend { color: #666; font-size: 0.85rem; }
.steps li { margin-bottom: 0.5rem; }
.steps ul { margin-top: 0.25rem; }
</style>
