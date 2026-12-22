<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { baselineLayout, validateLayout, type Layout } from './engine/layout'
import CuttingDiagram from './CuttingDiagram.vue'
import { optimize } from './engine/optimizer'
import type { UnplacedReason } from './engine/plan'
import { DEFAULT_ALLOWANCES, type Gift, type Roll } from './engine/types'
import { convert, fromMm, toMm, type Unit } from './engine/units'

type GiftRow = { name: string; l: number | null; w: number | null; h: number | null; qty: number | null }
type RollRow = { name: string; width: number | null; length: number | null }

const unit = ref<Unit>('in')
const allowRotation = ref(true)
const seam = ref<number | null>(fromMm(DEFAULT_ALLOWANCES.seamOverlapMm, 'in'))
const margin = ref<number | null>(fromMm(DEFAULT_ALLOWANCES.endMarginMm, 'in'))
const gifts = reactive<GiftRow[]>([{ name: 'Gift 1', l: 12, w: 8, h: 4, qty: 1 }])
const rolls = reactive<RollRow[]>([{ name: 'Roll 1', width: 30, length: 300 }])

// Keep what the user typed meaning the same physical size when the unit changes.
watch(unit, (to, from) => {
  const c = (v: number | null) => (v == null ? v : Math.round(convert(v, from, to) * 100) / 100)
  for (const g of gifts) [g.l, g.w, g.h] = [c(g.l), c(g.w), c(g.h)]
  for (const r of rolls) [r.width, r.length] = [c(r.width), c(r.length)]
  ;[seam.value, margin.value] = [c(seam.value), c(margin.value)]
})

const pos = (v: number | null): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

const giftProblem = (g: GiftRow) =>
  !pos(g.l) || !pos(g.w) || !pos(g.h)
    ? 'needs length, width and height above zero'
    : !(Number.isInteger(g.qty) && (g.qty as number) >= 1)
      ? 'quantity must be a whole number, 1 or more'
      : ''
const rollProblem = (r: RollRow) =>
  !pos(r.width) || !pos(r.length) ? 'needs width and length above zero' : ''

const allowancesOk = computed(() => (seam.value ?? -1) >= 0 && (margin.value ?? -1) >= 0)

const valid = computed(() => {
  const g: { gift: Gift; row: number }[] = []
  gifts.forEach((r, row) => {
    if (!giftProblem(r))
      g.push({
        row,
        gift: {
          name: r.name.trim() || `Gift ${row + 1}`,
          quantity: r.qty as number,
          box: { lengthMm: toMm(r.l!, unit.value), widthMm: toMm(r.w!, unit.value), heightMm: toMm(r.h!, unit.value) },
        },
      })
  })
  const rl: Roll[] = []
  rolls.forEach((r, i) => {
    if (!rollProblem(r))
      rl.push({ id: String(i), name: r.name.trim() || `Roll ${i + 1}`, widthMm: toMm(r.width!, unit.value), lengthMm: toMm(r.length!, unit.value) })
  })
  return { g, rl }
})

const allowances = computed(() => ({
  seamOverlapMm: toMm(seam.value ?? 0, unit.value),
  endMarginMm: toMm(margin.value ?? 0, unit.value),
}))
const giftList = computed(() => valid.value.g.map((x) => x.gift))

const layout = computed(() =>
  allowancesOk.value ? optimize(giftList.value, valid.value.rl, allowances.value, allowRotation.value) : null,
)
const baseline = computed(() =>
  allowancesOk.value ? baselineLayout(giftList.value, valid.value.rl, allowances.value, allowRotation.value) : null,
)
// Safety net: the optimizer is checked every time. A failure here is a bug, not user error.
const layoutErrors = computed(() =>
  layout.value ? validateLayout(layout.value, giftList.value, allowances.value, allowRotation.value) : [],
)

const d = (mm: number) => fromMm(mm, unit.value).toFixed(2)
const area = (mm2: number) => (mm2 / toMm(1, unit.value) ** 2).toFixed(1)
const reasonText: Record<UnplacedReason, string> = {
  'no-roll-wide-enough': 'does not fit the width of any roll',
  'out-of-paper': 'not enough roll length left',
}

const lines = computed(() => {
  const l = layout.value
  if (!l) return []
  return valid.value.g.map(({ gift }, gi) => {
    const mine = l.rolls.flatMap((r) => r.placements.filter((p) => p.giftIndex === gi).map((p) => ({ p, roll: r.roll })))
    const sheets = [...new Set(mine.map(({ p }) => `${d(p.placed.widthMm)} × ${d(p.placed.lengthMm)}${p.placed.rotated ? ' (rotated)' : ''}`))]
    const rollNames = [...new Set(mine.map(({ roll }) => roll.name))]
    return { gift, placed: mine.length, sheets, rollNames, bad: l.unplaced.filter((u) => u.giftIndex === gi) }
  })
})
const utilization = (l: Layout | null) =>
  l && l.consumedAreaMm2 > 0 ? (100 * l.sheetAreaMm2) / l.consumedAreaMm2 : 0
const savedPct = computed(() => {
  const b = baseline.value
  const l = layout.value
  return b && l && b.consumedAreaMm2 > 0 ? (100 * (b.consumedAreaMm2 - l.consumedAreaMm2)) / b.consumedAreaMm2 : 0
})

const addGift = () => gifts.push({ name: `Gift ${gifts.length + 1}`, l: null, w: null, h: null, qty: 1 })
const addRoll = () => rolls.push({ name: `Roll ${rolls.length + 1}`, width: null, length: null })
</script>

<template>
  <main>
    <h1>Gift Wrap Calculator</h1>

    <section class="bar">
      <label>Units
        <select v-model="unit"><option value="in">inches</option><option value="cm">centimeters</option></select>
      </label>
      <label>Seam overlap <input v-model.number="seam" type="number" min="0" step="any" /> {{ unit }}</label>
      <label>End margin <input v-model.number="margin" type="number" min="0" step="any" /> {{ unit }}</label>
      <label><input v-model="allowRotation" type="checkbox" /> Allow sheet rotation</label>
    </section>
    <p v-if="!allowancesOk" class="err">Seam overlap and end margin must be zero or more.</p>
    <p class="hint">Seam and end-margin defaults are placeholders until validated by a physical wrapping test.</p>

    <h2>Gifts</h2>
    <table>
      <thead><tr><th>Name</th><th>Length</th><th>Width</th><th>Height</th><th>Qty</th><th></th></tr></thead>
      <tbody>
        <template v-for="(g, i) in gifts" :key="i">
          <tr>
            <td><input v-model="g.name" /></td>
            <td><input v-model.number="g.l" type="number" min="0" step="any" /></td>
            <td><input v-model.number="g.w" type="number" min="0" step="any" /></td>
            <td><input v-model.number="g.h" type="number" min="0" step="any" /></td>
            <td><input v-model.number="g.qty" type="number" min="1" step="1" /></td>
            <td><button :disabled="gifts.length === 1" @click="gifts.splice(i, 1)">Remove</button></td>
          </tr>
          <tr v-if="giftProblem(g)"><td colspan="6" class="err">Row {{ i + 1 }} is ignored: {{ giftProblem(g) }}.</td></tr>
        </template>
      </tbody>
    </table>
    <button @click="addGift">Add gift</button>

    <h2>Paper rolls</h2>
    <table>
      <thead><tr><th>Name</th><th>Width</th><th>Length</th><th></th></tr></thead>
      <tbody>
        <template v-for="(r, i) in rolls" :key="i">
          <tr>
            <td><input v-model="r.name" /></td>
            <td><input v-model.number="r.width" type="number" min="0" step="any" /></td>
            <td><input v-model.number="r.length" type="number" min="0" step="any" /></td>
            <td><button @click="rolls.splice(i, 1)">Remove</button></td>
          </tr>
          <tr v-if="rollProblem(r)"><td colspan="4" class="err">Roll {{ i + 1 }} is ignored: {{ rollProblem(r) }}.</td></tr>
        </template>
      </tbody>
    </table>
    <button @click="addRoll">Add roll</button>

    <h2>Results</h2>
    <p class="hint">Heuristic layout across all gifts and rolls using straight cuts (strips across the roll, then along each strip). It is never worse than cutting gifts one at a time, but it is not proven optimal.</p>
    <p v-if="!valid.rl.length" class="err">Add at least one valid roll to see a plan.</p>
    <p v-else-if="!valid.g.length" class="err">Add at least one valid gift to see a plan.</p>
    <template v-else-if="layout && baseline">
      <p v-if="layoutErrors.length" class="err">Internal error: the layout failed validation. {{ layoutErrors.join('; ') }}</p>
      <table>
        <thead><tr><th>Gift</th><th>Placed</th><th>Sheet(s), across × along roll ({{ unit }})</th><th>Roll</th><th>Status</th></tr></thead>
        <tbody>
          <tr v-for="l in lines" :key="l.gift.name + l.gift.quantity">
            <td>{{ l.gift.name }}</td>
            <td>{{ l.placed }} of {{ l.gift.quantity }}</td>
            <td>{{ l.sheets.join('; ') || '—' }}</td>
            <td>{{ l.rollNames.join(', ') || '—' }}</td>
            <td>
              <span v-if="!l.bad.length" class="ok">All placed</span>
              <span v-for="u in l.bad" :key="u.reason" class="err">{{ u.count }} not placed: {{ reasonText[u.reason] }}. </span>
            </td>
          </tr>
        </tbody>
      </table>
      <table>
        <thead><tr><th>Roll</th><th>Length used (optimized)</th><th>Length used (one-at-a-time)</th><th>Roll length</th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in layout.rolls" :key="r.roll.id">
            <td>{{ r.roll.name }}</td>
            <td>{{ d(r.usedLengthMm) }} {{ unit }}</td>
            <td>{{ d(baseline.rolls[i]!.usedLengthMm) }} {{ unit }}</td>
            <td>{{ d(r.roll.lengthMm) }} {{ unit }}</td>
          </tr>
        </tbody>
      </table>
      <p>
        Paper consumed: <b>{{ area(layout.consumedAreaMm2) }}</b> {{ unit }}²
        (one-at-a-time: {{ area(baseline.consumedAreaMm2) }}; saved <b>{{ savedPct.toFixed(0) }}%</b>)
        · utilization <b>{{ utilization(layout).toFixed(0) }}%</b>
        (one-at-a-time {{ utilization(baseline).toFixed(0) }}%)
      </p>
      <h2>Cutting diagram</h2>
      <CuttingDiagram :layout="layout" :gifts="giftList" :unit="unit" />
    </template>
  </main>
</template>

<style>
body { font-family: system-ui, sans-serif; margin: 0; background: #fafafa; color: #222; }
main { max-width: 860px; margin: 0 auto; padding: 1rem; }
.bar { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
table { border-collapse: collapse; width: 100%; margin: 0.5rem 0; }
th, td { text-align: left; padding: 0.25rem 0.4rem; border-bottom: 1px solid #ddd; }
input[type='number'] { width: 5rem; }
.err { color: #b00020; }
.ok { color: #1b7a3a; }
.hint { color: #666; font-size: 0.9rem; }
</style>
