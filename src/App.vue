<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import CuttingDiagram from './CuttingDiagram.vue'
import { baselineLayout, validateLayout, type Layout } from './engine/layout'
import { optimize } from './engine/optimizer'
import type { UnplacedReason } from './engine/plan'
import { suggestPurchase } from './engine/purchase'
import { applyLayout, layoutRemnants } from './engine/remnants'
import type { Gift, Roll } from './engine/types'
import { convert, fromMm, toMm } from './engine/units'
import { uid, type GiftRow, type PaperRow } from './model'
import { loadState, saveState } from './storage'

const state = reactive(loadState())
const saveOk = ref(true)
watch(state, () => (saveOk.value = saveState(state)), { deep: true })

const unit = computed(() => state.unit)

// Keep what the user typed meaning the same physical size when the unit changes.
watch(
  () => state.unit,
  (to, from) => {
    const c = (v: number | null) => (v == null ? v : Math.round(convert(v, from, to) * 100) / 100)
    for (const g of state.gifts) [g.l, g.w, g.h] = [c(g.l), c(g.w), c(g.h)]
    for (const p of state.papers) [p.width, p.length] = [c(p.width), c(p.length)]
    ;[state.seam, state.margin, state.minUsable] = [c(state.seam), c(state.margin), c(state.minUsable)]
  },
)

const pos = (v: number | null): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

const giftProblem = (g: GiftRow) =>
  !pos(g.l) || !pos(g.w) || !pos(g.h)
    ? 'needs length, width and height above zero'
    : !(Number.isInteger(g.qty) && (g.qty as number) >= 1)
      ? 'quantity must be a whole number, 1 or more'
      : ''
const paperProblem = (p: PaperRow) =>
  !pos(p.width) || !pos(p.length) ? 'needs width and length above zero' : ''

const nonNeg = (v: number | null) => typeof v === 'number' && Number.isFinite(v) && v >= 0
const settingsOk = computed(() => nonNeg(state.seam) && nonNeg(state.margin) && nonNeg(state.minUsable))

const validPapers = computed<Roll[]>(() =>
  state.papers
    .filter((p) => !paperProblem(p))
    .map((p, i) => ({
      id: p.id,
      name: p.name.trim() || `Paper ${i + 1}`,
      kind: p.kind,
      pattern: p.pattern.trim() || undefined,
      directional: p.directional,
      widthMm: toMm(p.width!, state.unit),
      lengthMm: toMm(p.length!, state.unit),
    })),
)

/** Valid gifts, each remembering the row it came from. */
const validGifts = computed(() => {
  const out: { gift: Gift; row: GiftRow }[] = []
  state.gifts.forEach((r, i) => {
    if (giftProblem(r)) return
    out.push({
      row: r,
      gift: {
        name: r.name.trim() || `Gift ${i + 1}`,
        quantity: r.qty as number,
        allowedPaperIds: r.allowed.length ? [...r.allowed] : undefined,
        box: { lengthMm: toMm(r.l!, state.unit), widthMm: toMm(r.w!, state.unit), heightMm: toMm(r.h!, state.unit) },
      },
    })
  })
  return out
})
const giftList = computed(() => validGifts.value.map((x) => x.gift))

const allowances = computed(() => ({
  seamOverlapMm: toMm(state.seam ?? 0, state.unit),
  endMarginMm: toMm(state.margin ?? 0, state.unit),
}))
const minUsableMm = computed(() => toMm(state.minUsable ?? 0, state.unit))

const ready = computed(() => settingsOk.value && validPapers.value.length > 0 && giftList.value.length > 0)

const layout = computed(() =>
  ready.value ? optimize(giftList.value, validPapers.value, allowances.value, state.allowRotation) : null,
)
const baseline = computed(() =>
  ready.value ? baselineLayout(giftList.value, validPapers.value, allowances.value, state.allowRotation) : null,
)
// Safety net: the optimizer is checked every time. A failure here is a bug, not user error.
const layoutErrors = computed(() =>
  layout.value ? validateLayout(layout.value, giftList.value, allowances.value, state.allowRotation) : [],
)
const remnants = computed(() => (layout.value ? layoutRemnants(layout.value, minUsableMm.value) : null))
const purchase = computed(() =>
  layout.value && layout.value.unplaced.length
    ? suggestPurchase(giftList.value, validPapers.value, allowances.value, state.allowRotation)
    : undefined,
)

const d = (mm: number) => fromMm(mm, state.unit).toFixed(2)
const area = (mm2: number) => (mm2 / toMm(1, state.unit) ** 2).toFixed(1)
const reasonText: Record<UnplacedReason, string> = {
  'no-roll-wide-enough': 'does not fit the width of any paper it may use',
  'out-of-paper': 'not enough paper left',
  'no-allowed-paper': 'none of the paper it is restricted to is in stock',
}

const lines = computed(() => {
  const l = layout.value
  if (!l) return []
  return validGifts.value.map(({ gift }, gi) => {
    const mine = l.rolls.flatMap((r) => r.placements.filter((p) => p.giftIndex === gi).map((p) => ({ p, roll: r.roll })))
    const sheets = [...new Set(mine.map(({ p }) => `${d(p.placed.widthMm)} × ${d(p.placed.lengthMm)}${p.placed.rotated ? ' (rotated)' : ''}`))]
    const rollNames = [...new Set(mine.map(({ roll }) => roll.name))]
    return { gift, placed: mine.length, sheets, rollNames, bad: l.unplaced.filter((u) => u.giftIndex === gi) }
  })
})
const placedTotal = computed(() => layout.value?.rolls.reduce((n, r) => n + r.placements.length, 0) ?? 0)
const utilization = (l: Layout | null) =>
  l && l.consumedAreaMm2 > 0 ? (100 * l.sheetAreaMm2) / l.consumedAreaMm2 : 0
const savedPct = computed(() => {
  const b = baseline.value
  const l = layout.value
  return b && l && b.consumedAreaMm2 > 0 ? (100 * (b.consumedAreaMm2 - l.consumedAreaMm2)) / b.consumedAreaMm2 : 0
})
/** Leftover pieces that would be recorded as new stock on confirming the cuts. */
const keptPieces = computed(() => {
  if (!remnants.value || !layout.value) return { count: 0, areaMm2: 0 }
  let count = 0
  let areaMm2 = 0
  for (const rl of layout.value.rolls) {
    for (const p of remnants.value.byRoll.get(rl.roll.id)?.pieces ?? []) {
      if (!p.reusable || (p.kind === 'tail' && rl.roll.kind !== 'sheet')) continue
      count++
      areaMm2 += p.widthMm * p.lengthMm
    }
  }
  return { count, areaMm2 }
})
const kindLabel = (p: Roll) => (p.kind === 'sheet' ? 'leftover sheet' : 'roll')

const addGift = () =>
  state.gifts.push({ id: uid(), name: `Gift ${state.gifts.length + 1}`, l: null, w: null, h: null, qty: 1, allowed: [] })
const addPaper = (kind: 'roll' | 'sheet') =>
  state.papers.push({
    id: uid(),
    name: kind === 'roll' ? `Roll ${state.papers.length + 1}` : `Leftover ${state.papers.length + 1}`,
    kind,
    pattern: '',
    directional: false,
    width: null,
    length: null,
  })
function removePaper(id: string) {
  state.papers = state.papers.filter((p) => p.id !== id)
  for (const g of state.gifts) g.allowed = g.allowed.filter((a) => a !== id)
}
function toggleAllowed(g: GiftRow, id: string) {
  g.allowed = g.allowed.includes(id) ? g.allowed.filter((a) => a !== id) : [...g.allowed, id]
}
const allowedSummary = (g: GiftRow) => {
  const names = state.papers.filter((p) => g.allowed.includes(p.id)).map((p, i) => p.name.trim() || `Paper ${i + 1}`)
  return names.length ? names.join(', ') : 'Any paper'
}

/** Round down in the display unit so a recorded leftover is never bigger than the real one. */
const displayDown = (mm: number) => Math.floor(fromMm(mm, state.unit) * 100 + 1e-6) / 100

/** Record that the planned cuts were made: shrink the stock and drop wrapped gifts. */
function confirmCuts() {
  const l = layout.value
  if (!l || placedTotal.value === 0) return
  if (
    !window.confirm(
      'Record these cuts?\n\nThis shortens the rolls, replaces used leftover sheets with what remains, ' +
        'and removes the wrapped gifts from the list. It cannot be undone.',
    )
  )
    return

  const after = applyLayout(validPapers.value, l, minUsableMm.value, uid)
  const byId = new Map(after.map((p) => [p.id, p]))
  const validIds = new Set(validPapers.value.map((p) => p.id))
  const known = new Set(state.papers.map((p) => p.id))

  // Rows that were ignored as invalid are left exactly as typed.
  state.papers = state.papers.filter((p) => !validIds.has(p.id) || byId.has(p.id))
  for (const row of state.papers) {
    const next = byId.get(row.id)
    if (next && next.kind !== 'sheet') row.length = displayDown(next.lengthMm)
  }
  for (const p of after) {
    if (known.has(p.id)) continue
    state.papers.push({
      id: p.id,
      name: p.name,
      kind: 'sheet',
      pattern: p.pattern ?? '',
      directional: !!p.directional,
      width: displayDown(p.widthMm),
      length: displayDown(p.lengthMm),
    })
  }

  const wrapped = new Map<GiftRow, number>()
  for (const rl of l.rolls)
    for (const p of rl.placements) {
      const row = validGifts.value[p.giftIndex]!.row
      wrapped.set(row, (wrapped.get(row) ?? 0) + 1)
    }
  for (const [row, n] of wrapped) row.qty = (row.qty as number) - n
  state.gifts = state.gifts.filter((g) => g.qty !== 0)
}

function resetAll() {
  if (!window.confirm('Delete all gifts and paper and start over?')) return
  state.gifts = []
  state.papers = []
}
</script>

<template>
  <main>
    <h1>Gift Wrap Calculator</h1>

    <section class="bar">
      <label>Units
        <select v-model="state.unit"><option value="in">inches</option><option value="cm">centimeters</option></select>
      </label>
      <label>Seam overlap <input v-model.number="state.seam" type="number" min="0" step="any" /> {{ unit }}</label>
      <label>End margin <input v-model.number="state.margin" type="number" min="0" step="any" /> {{ unit }}</label>
      <label>Keep leftovers at least <input v-model.number="state.minUsable" type="number" min="0" step="any" /> {{ unit }} on each side</label>
      <label><input v-model="state.allowRotation" type="checkbox" /> Allow sheet rotation</label>
    </section>
    <p v-if="!settingsOk" class="err">Seam overlap, end margin and minimum leftover size must be zero or more.</p>
    <p class="hint">Seam and end-margin defaults are placeholders until validated by a physical wrapping test. Your gifts and paper are saved in this browser.</p>
    <p v-if="!saveOk" class="err">Could not save to this browser. Your changes will be lost when you close the page.</p>

    <h2>Gifts</h2>
    <table>
      <thead><tr><th>Name</th><th>Length</th><th>Width</th><th>Height</th><th>Qty</th><th>Paper</th><th></th></tr></thead>
      <tbody>
        <template v-for="(g, i) in state.gifts" :key="g.id">
          <tr>
            <td><input v-model="g.name" /></td>
            <td><input v-model.number="g.l" type="number" min="0" step="any" /></td>
            <td><input v-model.number="g.w" type="number" min="0" step="any" /></td>
            <td><input v-model.number="g.h" type="number" min="0" step="any" /></td>
            <td><input v-model.number="g.qty" type="number" min="1" step="1" /></td>
            <td>
              <details class="pick">
                <summary>{{ allowedSummary(g) }}</summary>
                <label v-for="p in state.papers" :key="p.id" class="opt">
                  <input type="checkbox" :checked="g.allowed.includes(p.id)" @change="toggleAllowed(g, p.id)" />
                  {{ p.name || 'Unnamed' }}
                </label>
                <span v-if="!state.papers.length" class="hint">No paper yet.</span>
                <span class="hint">None ticked means any paper.</span>
              </details>
            </td>
            <td><button @click="state.gifts.splice(i, 1)">Remove</button></td>
          </tr>
          <tr v-if="giftProblem(g)"><td colspan="7" class="err">Row {{ i + 1 }} is ignored: {{ giftProblem(g) }}.</td></tr>
        </template>
      </tbody>
    </table>
    <button @click="addGift">Add gift</button>

    <h2>Paper in stock</h2>
    <table>
      <thead><tr><th>Name</th><th>Type</th><th>Width</th><th>Length</th><th>Pattern</th><th title="Directional patterns are never rotated">Directional</th><th></th></tr></thead>
      <tbody>
        <template v-for="(p, i) in state.papers" :key="p.id">
          <tr>
            <td><input v-model="p.name" /></td>
            <td><select v-model="p.kind"><option value="roll">Roll</option><option value="sheet">Leftover sheet</option></select></td>
            <td><input v-model.number="p.width" type="number" min="0" step="any" /></td>
            <td><input v-model.number="p.length" type="number" min="0" step="any" /></td>
            <td><input v-model="p.pattern" placeholder="optional" /></td>
            <td><input v-model="p.directional" type="checkbox" /></td>
            <td><button @click="removePaper(p.id)">Remove</button></td>
          </tr>
          <tr v-if="paperProblem(p)"><td colspan="7" class="err">Row {{ i + 1 }} is ignored: {{ paperProblem(p) }}.</td></tr>
        </template>
      </tbody>
    </table>
    <button @click="addPaper('roll')">Add roll</button>
    <button @click="addPaper('sheet')">Add leftover sheet</button>
    <button class="danger" @click="resetAll">Clear everything</button>

    <h2>Results</h2>
    <p class="hint">Heuristic layout across all gifts and paper using straight cuts (strips across the paper, then along each strip). Leftover sheets are used before fresh rolls. It is never worse than cutting gifts one at a time, but it is not proven optimal.</p>
    <p v-if="!validPapers.length" class="err">Add at least one valid roll or leftover sheet to see a plan.</p>
    <p v-else-if="!giftList.length" class="err">Add at least one valid gift to see a plan.</p>
    <template v-else-if="layout && baseline && remnants">
      <p v-if="layoutErrors.length" class="err">Internal error: the layout failed validation. {{ layoutErrors.join('; ') }}</p>
      <table>
        <thead><tr><th>Gift</th><th>Placed</th><th>Sheet(s), across × along ({{ unit }})</th><th>Paper</th><th>Status</th></tr></thead>
        <tbody>
          <tr v-for="(l, i) in lines" :key="i">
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
      <p v-if="purchase" class="warn">
        Not enough paper to wrap everything. Buying about <b>{{ d(purchase.lengthMm) }} {{ unit }}</b> more of
        "{{ purchase.rollName }}" ({{ d(purchase.rollWidthMm) }} {{ unit }} wide) would cover the rest, using your current stock first.
      </p>
      <table>
        <thead><tr><th>Paper</th><th>Type</th><th>Length used (optimized)</th><th>Length used (one-at-a-time)</th><th>Length in stock</th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in layout.rolls" :key="r.roll.id">
            <td>{{ r.roll.name }}</td>
            <td>{{ kindLabel(r.roll) }}</td>
            <td>{{ d(r.usedLengthMm) }} {{ unit }}</td>
            <td>{{ d(baseline.rolls[i]!.usedLengthMm) }} {{ unit }}</td>
            <td>{{ d(validPapers[i]!.lengthMm) }} {{ unit }}</td>
          </tr>
        </tbody>
      </table>
      <p>
        Paper consumed: <b>{{ area(layout.consumedAreaMm2) }}</b> {{ unit }}²
        (one-at-a-time: {{ area(baseline.consumedAreaMm2) }}; saved <b>{{ savedPct.toFixed(0) }}%</b>)
        · utilization <b>{{ utilization(layout).toFixed(0) }}%</b>
        (one-at-a-time {{ utilization(baseline).toFixed(0) }}%)
      </p>
      <p>
        Leftovers worth keeping: <b>{{ keptPieces.count }}</b> new piece{{ keptPieces.count === 1 ? '' : 's' }}
        ({{ area(keptPieces.areaMm2) }} {{ unit }}²) · discarded as waste: <b>{{ area(remnants.wasteAreaMm2) }}</b> {{ unit }}²
      </p>
      <p>
        <button :disabled="placedTotal === 0 || layoutErrors.length > 0" @click="confirmCuts">
          I made these cuts: update my paper and gifts
        </button>
      </p>
      <h2>Cutting diagram</h2>
      <CuttingDiagram :layout="layout" :gifts="giftList" :unit="state.unit" />
    </template>
  </main>
</template>

<style>
body { font-family: system-ui, sans-serif; margin: 0; background: #fafafa; color: #222; }
main { max-width: 900px; margin: 0 auto; padding: 1rem; }
.bar { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
table { border-collapse: collapse; width: 100%; margin: 0.5rem 0; }
th, td { text-align: left; padding: 0.25rem 0.4rem; border-bottom: 1px solid #ddd; }
input[type='number'] { width: 5rem; }
button { margin-right: 0.5rem; }
.err { color: #b00020; }
.warn { color: #8a5a00; background: #fff6e0; padding: 0.5rem; border-radius: 4px; }
.ok { color: #1b7a3a; }
.hint { color: #666; font-size: 0.9rem; }
.danger { color: #b00020; }
.pick summary { cursor: pointer; max-width: 9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pick .opt { display: block; }
</style>
