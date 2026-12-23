<script setup lang="ts">
import Button from 'primevue/button'
import Card from 'primevue/card'
import Checkbox from 'primevue/checkbox'
import Column from 'primevue/column'
import Dialog from 'primevue/dialog'
import DataTable from 'primevue/datatable'
import InputNumber from 'primevue/inputnumber'
import InputText from 'primevue/inputtext'
import Message from 'primevue/message'
import Password from 'primevue/password'
import Select from 'primevue/select'
import SelectButton from 'primevue/selectbutton'
import Tab from 'primevue/tab'
import TabList from 'primevue/tablist'
import TabPanel from 'primevue/tabpanel'
import TabPanels from 'primevue/tabpanels'
import Tabs from 'primevue/tabs'
import Tag from 'primevue/tag'
import { computed, reactive, ref, watch } from 'vue'
import CuttingDiagram from './CuttingDiagram.vue'
import { baselineLayout, validateLayout, type Layout } from './engine/layout'
import { optimize } from './engine/optimizer'
import type { UnplacedReason } from './engine/plan'
import { suggestPurchase } from './engine/purchase'
import { applyLayout, layoutRemnants } from './engine/remnants'
import { rankPapers, type PaperFit } from './engine/suggest'
import type { Gift, Roll } from './engine/types'
import { convert, fromMm, toMm } from './engine/units'
import WeighRoll from './WeighRoll.vue'
import { emptyWeigh, uid, type GiftRow, type PaperRow, type WeighNotes } from './model'
import { loadCache, putProduct, saveCache } from './lookup/cache'
import { parseLookupInput } from './lookup/codes'
import { lookupProduct } from './lookup/lookup'
import { buildProviders, loadBricksetKey, saveBricksetKey } from './lookup/providers'
import type { Confidence, Source } from './lookup/types'
import { loadPhotos, savePhotos, shrinkImage } from './photos'
import { loadState, saveState } from './storage'

const state = reactive(loadState())
const saveOk = ref(true)
watch(state, () => (saveOk.value = saveState(state)), { deep: true })

// Pattern photos live apart from the main state, keyed by paper id.
const photos = reactive(loadPhotos())
const photosOk = ref(true)
watch(photos, () => (photosOk.value = savePhotos(photos)), { deep: true })
const photoMessage = ref('')
const viewing = ref('')
const photoInput = ref<HTMLInputElement | null>(null)
let photoFor = ''
const viewedName = computed(() => state.papers.find((p) => p.id === viewing.value)?.name.trim() || 'Paper')
// Forget photos of paper that is gone (removed, or used up by confirming cuts).
watch(
  () => state.papers.map((p) => p.id).join(),
  () => {
    const ids = new Set(state.papers.map((p) => p.id))
    for (const id of Object.keys(photos)) if (!ids.has(id)) delete photos[id]
  },
  { immediate: true },
)
function pickPhoto(id: string) {
  photoFor = id
  photoMessage.value = ''
  photoInput.value?.click()
}
async function onPhoto(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // so choosing the same file again still fires
  if (!file || !photoFor) return
  const id = photoFor
  try {
    const url = await shrinkImage(file)
    if (state.papers.some((p) => p.id === id)) photos[id] = url
  } catch {
    photoMessage.value = 'Could not read that file as a picture. Try a JPEG or PNG photo.'
  }
}

const unit = computed(() => state.unit)
const showSettings = ref(false)
const tab = ref('session')
const weighing = ref<PaperRow | null>(null)

// Product lookup: cache of dimensions found or confirmed earlier.
const productCache = ref(loadCache())
const bricksetKey = ref(loadBricksetKey())
const keySaved = ref(true)
watch(bricksetKey, (k) => (keySaved.value = saveBricksetKey(k)))
const providers = buildProviders(() => bricksetKey.value)
const lookupInput = ref('')
const lookupBusy = ref(false)
const lookupMessage = ref('')
const lookupMissCode = ref('') // set when a blank gift can be added for a code that was not found
const sourceLabel: Record<Source, string> = { manual: 'entered by you', brickset: 'Brickset', bricklink: 'BrickLink' }
const confidenceHint: Record<Confidence, string> = {
  verified: 'confirmed against the box',
  high: 'high confidence',
  medium: 'medium confidence: check against the box',
  low: 'low confidence: check against the box',
}
const dispDim = (mm: number) => Math.round(fromMm(mm, state.unit) * 100) / 100

async function runLookup() {
  lookupMissCode.value = ''
  lookupBusy.value = true
  try {
    const productCacheBefore = productCache.value
    const { outcome, cache } = await lookupProduct(lookupInput.value, { providers, cache: productCacheBefore })
    productCache.value = cache
    if (cache !== productCacheBefore) saveCache(cache)
    switch (outcome.status) {
      case 'invalid-input':
        lookupMessage.value = outcome.message
        return
      case 'found': {
        const p = outcome.product
        state.gifts.push({
          id: uid(),
          name: p.name,
          l: dispDim(p.dims.lengthMm),
          w: dispDim(p.dims.widthMm),
          h: dispDim(p.dims.heightMm),
          qty: 1,
          giftee: '',
          code: p.key,
          note: `Box size from ${sourceLabel[p.source]}${outcome.fromCache ? ' (saved earlier)' : ''}, ${confidenceHint[p.confidence]}.`,
        })
        lookupMessage.value = `Added "${p.name}". Measure the real box if you can.`
        lookupInput.value = ''
        return
      }
      case 'no-dimensions':
        lookupMissCode.value = outcome.key.cacheKey
        lookupMessage.value = `Found "${outcome.name}" but no box size. Enter the dimensions by hand.`
        return
      case 'unavailable':
        lookupMissCode.value = outcome.key.cacheKey
        lookupMessage.value = `Lookup is unavailable right now (${outcome.messages.join('; ')}). Enter the dimensions by hand.`
        return
      case 'not-found':
        lookupMissCode.value = outcome.key.cacheKey
        lookupMessage.value = 'Brickset has no set with that number. Check the number, or enter the dimensions by hand.'
    }
  } finally {
    lookupBusy.value = false
  }
}

function addBlankForCode() {
  state.gifts.push({ id: uid(), name: '', l: null, w: null, h: null, qty: 1, giftee: '', code: lookupMissCode.value, note: 'Box size not found: enter it by hand.' })
  lookupMissCode.value = ''
  lookupMessage.value = ''
  lookupInput.value = ''
}

/** Save a gift's hand-entered box size so the same code fills in next time. */
function rememberGift(g: GiftRow) {
  if (giftProblem(g) || !g.code) return
  productCache.value = putProduct(productCache.value, {
    key: g.code,
    name: g.name.trim() || g.code,
    dims: { lengthMm: toMm(g.l!, state.unit), widthMm: toMm(g.w!, state.unit), heightMm: toMm(g.h!, state.unit) },
    source: 'manual',
    confidence: 'verified',
    retrievedAt: new Date().toISOString(),
    userVerified: true,
  })
  saveCache(productCache.value)
  g.note = 'Saved by you: this size will fill in next time.'
}

const lookupCodeOk = computed(() => parseLookupInput(lookupInput.value).ok)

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

const paperName = (p: PaperRow) => p.name.trim() || `Paper ${state.papers.indexOf(p) + 1}`
const giftName = (g: GiftRow) => g.name.trim() || `Gift ${state.gifts.indexOf(g) + 1}`

/** Valid paper, each remembering the row it came from. */
const validPaperRows = computed(() =>
  state.papers
    .filter((p) => !paperProblem(p))
    .map((row) => ({
      row,
      roll: {
        id: row.id,
        name: paperName(row),
        kind: row.kind,
        widthMm: toMm(row.width!, state.unit),
        lengthMm: toMm(row.length!, state.unit),
      } as Roll,
    })),
)
const validPapers = computed(() => validPaperRows.value.map((x) => x.roll))

// The session: the gifts picked to wrap now, the occasion, and the paper.
const session = state.session
const sessionRows = computed(() => state.gifts.filter((g) => session.giftIds.includes(g.id)))
/** For the gift table's checkboxes: the picked rows, kept in the order of the gift list. */
const sessionSelection = computed({
  get: () => sessionRows.value,
  set: (rows: GiftRow[]) => (session.giftIds = rows.map((r) => r.id)),
})
// Forget picked gifts that are gone (removed, or all wrapped by confirming cuts).
watch(
  () => state.gifts.map((g) => g.id).join(),
  () => {
    const ids = new Set(state.gifts.map((g) => g.id))
    session.giftIds = session.giftIds.filter((id) => ids.has(id))
  },
)
const incompletePicks = computed(() => sessionRows.value.filter((g) => giftProblem(g)))

/** The picked gifts that can be planned, each remembering the row it came from. */
const validGifts = computed(() =>
  sessionRows.value
    .filter((r) => !giftProblem(r))
    .map((row) => ({
      row,
      gift: {
        name: giftName(row),
        quantity: row.qty as number,
        box: { lengthMm: toMm(row.l!, state.unit), widthMm: toMm(row.w!, state.unit), heightMm: toMm(row.h!, state.unit) },
      } as Gift,
    })),
)
const giftList = computed(() => validGifts.value.map((x) => x.gift))

const sessionOccasionOptions = computed(() => [
  ...state.occasions.map((o) => ({ value: o.id, label: occasionName(o) })),
  { value: 'any', label: 'Any occasion' },
])
const sessionOccasionName = computed(() => sessionOccasionOptions.value.find((o) => o.value === session.occasion)?.label ?? '')
// A paper picked by hand belongs to the occasion it was picked for.
watch(
  () => session.occasion,
  () => (session.paperId = ''),
)
/** Paper the session may use: valid, and for the picked occasion. */
const candidatePapers = computed(() =>
  session.occasion === ''
    ? []
    : validPaperRows.value.filter((x) => session.occasion === 'any' || x.row.occasion === session.occasion).map((x) => x.roll),
)

const allowances = computed(() => ({
  seamOverlapMm: toMm(state.seam ?? 0, state.unit),
  endMarginMm: toMm(state.margin ?? 0, state.unit),
  roundUpToMm: toMm(1, state.unit), // whole inches or centimetres: finer cuts are not practical with a ruler
}))
const minUsableMm = computed(() => toMm(state.minUsable ?? 0, state.unit))

const ready = computed(() => settingsOk.value && candidatePapers.value.length > 0 && giftList.value.length > 0)

/** Every candidate paper, best first: wraps the most gifts, then leaves the least over. */
const fits = computed(() => (ready.value ? rankPapers(giftList.value, candidatePapers.value, allowances.value, state.allowRotation) : []))
const suggested = computed(() => fits.value[0])
/** The paper picked by hand if it is still a candidate, else the suggested one. */
const chosen = computed(() => fits.value.find((f) => f.paper.id === session.paperId) ?? suggested.value)
const chosenSelection = computed({
  get: () => chosen.value ?? null,
  set: (f: PaperFit | null) => (session.paperId = f ? f.paper.id : ''),
})
const leftText = (f: PaperFit) =>
  f.paper.kind === 'sheet'
    ? `${area(f.leftoverMm2)} ${unit.value}² left`
    : `${d(f.paper.lengthMm - (f.layout.rolls[0]?.usedLengthMm ?? 0))} ${unit.value} left of ${d(f.paper.lengthMm)}`

const layout = computed(() => chosen.value?.layout ?? null)
const baseline = computed(() =>
  chosen.value ? baselineLayout(giftList.value, [chosen.value.paper], allowances.value, state.allowRotation) : null,
)
// Safety net: the optimizer is checked every time. A failure here is a bug, not user error.
const layoutErrors = computed(() =>
  layout.value ? validateLayout(layout.value, giftList.value, allowances.value, state.allowRotation) : [],
)
const remnants = computed(() => (layout.value ? layoutRemnants(layout.value, minUsableMm.value) : null))
const purchase = computed(() =>
  layout.value && layout.value.unplaced.length
    ? suggestPurchase(giftList.value, [chosen.value!.paper], allowances.value, state.allowRotation)
    : undefined,
)

const d = (mm: number) => fromMm(mm, state.unit).toFixed(2)
const area = (mm2: number) => (mm2 / toMm(1, state.unit) ** 2).toFixed(1)
const reasonText: Record<UnplacedReason, string> = {
  'no-roll-wide-enough': 'too big for this paper',
  'out-of-paper': 'not enough paper left',
  'no-allowed-paper': 'none of the paper it is restricted to is in stock',
}

const lines = computed(() => {
  const l = layout.value
  if (!l) return []
  return validGifts.value.map(({ gift, row }, gi) => {
    const mine = l.rolls.flatMap((r) => r.placements.filter((p) => p.giftIndex === gi).map((p) => ({ p, roll: r.roll })))
    const sheets = [...new Set(mine.map(({ p }) => `${d(p.placed.widthMm)} × ${d(p.placed.lengthMm)}${p.placed.rotated ? ' (rotated)' : ''}`))]
    const rollNames = [...new Set(mine.map(({ roll }) => roll.name))]
    return { gift, giftee: row.giftee.trim(), placed: mine.length, sheets, rollNames, bad: l.unplaced.filter((u) => u.giftIndex === gi) }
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
  state.gifts.push({ id: uid(), name: `Gift ${state.gifts.length + 1}`, l: null, w: null, h: null, qty: 1, giftee: '', code: '', note: '' })
/** Which paper the inventory table shows. */
const paperFilter = ref('all') // 'all', 'none' (no occasion), or an occasion id
const shownPapers = computed(() =>
  paperFilter.value === 'all'
    ? state.papers
    : state.papers.filter((p) => p.occasion === (paperFilter.value === 'none' ? '' : paperFilter.value)),
)
const occasionName = (o: { name: string }) => o.name.trim() || 'Unnamed occasion'
const filterOptions = computed(() => {
  const count = (id: string) => state.papers.filter((p) => p.occasion === id).length
  return [
    { value: 'all', label: `All (${state.papers.length})` },
    ...state.occasions.map((o) => ({ value: o.id, label: `${occasionName(o)} (${count(o.id)})` })),
    ...(count('') ? [{ value: 'none', label: `No occasion (${count('')})` }] : []),
  ]
})
// A filter on something that is gone (an occasion removed, or the last unfiled paper filed) would show an empty table.
watch(filterOptions, (opts) => {
  if (!opts.some((o) => o.value === paperFilter.value)) paperFilter.value = 'all'
})

const addOccasion = () => state.occasions.push({ id: uid(), name: '' })
function removeOccasion(id: string) {
  const used = state.papers.filter((p) => p.occasion === id).length
  const name = occasionName(state.occasions.find((o) => o.id === id)!)
  if (used && !window.confirm(`${used} paper${used === 1 ? ' is' : 's are'} filed under "${name}". They will be left with no occasion. Remove it?`)) return
  state.occasions = state.occasions.filter((o) => o.id !== id)
  for (const p of state.papers) if (p.occasion === id) p.occasion = ''
  if (session.occasion === id) session.occasion = ''
}
const addPaper = (kind: 'roll' | 'sheet') =>
  state.papers.push({
    id: uid(),
    name: kind === 'roll' ? `Roll ${state.papers.length + 1}` : `Leftover ${state.papers.length + 1}`,
    kind,
    // Added while an occasion is showing: file it there, or it would vanish from the table.
    occasion: state.occasions.some((o) => o.id === paperFilter.value) ? paperFilter.value : '',
    width: null,
    length: null,
    weigh: emptyWeigh(),
  })
function removePaper(id: string) {
  state.papers = state.papers.filter((p) => p.id !== id)
  delete photos[id]
}
const unitOptions = [
  { label: 'inches', value: 'in' },
  { label: 'centimeters', value: 'cm' },
]
const occasionOptions = computed(() => state.occasions.map((o) => ({ value: o.id, label: occasionName(o) })))
const kindOptions = [
  { label: 'Roll', value: 'roll' },
  { label: 'Leftover sheet', value: 'sheet' },
]
/** Rows that get a full-width line under them: a note about where the size came from, or why the row is ignored. */
const giftExpanded = computed(() => Object.fromEntries(state.gifts.filter((g) => g.note || giftProblem(g)).map((g) => [g.id, true])))
const paperExpanded = computed(() => Object.fromEntries(state.papers.filter((p) => paperProblem(p)).map((p) => [p.id, true])))

/** Round down in the display unit so a recorded leftover is never bigger than the real one. */
const displayDown = (mm: number) => Math.floor(fromMm(mm, state.unit) * 100 + 1e-6) / 100

/** Record that the planned cuts were made: shrink the paper and drop wrapped gifts from the list. */
function confirmCuts() {
  const l = layout.value
  if (!l || placedTotal.value === 0) return
  if (
    !window.confirm(
      'Record these cuts?\n\nThis shortens the roll (or replaces the leftover sheet with what remains) ' +
        'and removes the wrapped gifts from your gift list. It cannot be undone.',
    )
  )
    return

  const occasionOf = new Map(state.papers.map((p) => [p.id, p.occasion]))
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
    if (p.madeFrom && photos[p.madeFrom]) photos[p.id] = photos[p.madeFrom]!
    state.papers.push({
      id: p.id,
      name: p.name,
      kind: 'sheet',
      occasion: occasionOf.get(p.madeFrom ?? '') ?? '',
      width: displayDown(p.widthMm),
      length: displayDown(p.lengthMm),
      weigh: emptyWeigh(),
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

/** Take a weight-based length for the roll being weighed, and remember its sample and core. */
function applyWeighed(lengthMm: number, notes: WeighNotes, cautious: boolean) {
  const row = weighing.value
  if (!row) return
  const v = fromMm(lengthMm, state.unit)
  row.length = cautious ? Math.floor(v * 10) / 10 : Math.round(v * 10) / 10
  row.weigh = notes
  weighing.value = null
}

function resetAll() {
  if (!window.confirm('Delete all gifts and paper and start over?')) return
  state.gifts = []
  state.papers = []
  for (const id of Object.keys(photos)) delete photos[id]
}
</script>

<template>
  <main class="page">
    <header class="top">
      <div>
        <h1>Gift Wrap Calculator</h1>
        <p class="hint">Work out how much wrapping paper a pile of gifts needs, and where to cut it. Your gifts and paper are saved in this browser.</p>
      </div>
      <Button icon="pi pi-cog" severity="secondary" rounded aria-label="Settings" title="Settings" @click="showSettings = true" />
    </header>

    <Message v-if="!settingsOk" severity="error" size="small">
      Seam overlap, end margin and minimum leftover size must be zero or more.
      <Button label="Open settings" text size="small" @click="showSettings = true" />
    </Message>
    <Message v-if="!saveOk" severity="error" size="small">Could not save to this browser. Your changes will be lost when you close the page.</Message>
    <Message v-if="!photosOk" severity="error" size="small">Could not save the pattern photos: browser storage is full. Remove a photo or two.</Message>

    <input ref="photoInput" type="file" accept="image/*" hidden @change="onPhoto" />
    <Dialog :visible="!!viewing" modal dismissable-mask :header="viewedName" :style="{ width: '34rem' }" :breakpoints="{ '640px': '95vw' }" @update:visible="viewing = ''">
      <img v-if="photos[viewing]" :src="photos[viewing]" :alt="'Pattern of ' + viewedName" class="photo-large" />
    </Dialog>

    <WeighRoll :paper="weighing" :unit="state.unit" @close="weighing = null" @apply="applyWeighed" />

    <Dialog v-model:visible="showSettings" modal dismissable-mask header="Settings" :style="{ width: '34rem' }" :breakpoints="{ '640px': '95vw' }">
      <h3 class="dialog-heading">Wrapping</h3>
      <div class="grid">
        <div class="field">
          <label for="unit">Units</label>
          <Select v-model="state.unit" input-id="unit" :options="unitOptions" option-label="label" option-value="value" fluid />
        </div>
        <div class="field">
          <label for="seam">Seam overlap</label>
          <InputNumber v-model="state.seam" input-id="seam" :min="0" :max-fraction-digits="3" :use-grouping="false" :suffix="' ' + unit" fluid />
        </div>
        <div class="field">
          <label for="margin">End margin</label>
          <InputNumber v-model="state.margin" input-id="margin" :min="0" :max-fraction-digits="3" :use-grouping="false" :suffix="' ' + unit" fluid />
        </div>
        <div class="field">
          <label for="minUsable">Keep leftovers at least</label>
          <InputNumber v-model="state.minUsable" input-id="minUsable" :min="0" :max-fraction-digits="3" :use-grouping="false" :suffix="' ' + unit" fluid />
        </div>
        <div class="field check">
          <Checkbox v-model="state.allowRotation" input-id="rotate" binary />
          <label for="rotate">Allow sheet rotation</label>
        </div>
      </div>
      <Message v-if="!settingsOk" severity="error" size="small">Seam overlap, end margin and minimum leftover size must be zero or more.</Message>
      <p class="hint">Seam and end-margin defaults are placeholders until validated by a physical wrapping test. Sheet sizes are rounded up to the next whole {{ state.unit === 'in' ? 'inch' : 'centimeter' }} so cuts are easy to measure.</p>

      <h3 class="dialog-heading">Occasions</h3>
      <p class="hint">What each paper is for. Pick one per paper in the Paper in stock tab.</p>
      <div v-for="o in state.occasions" :key="o.id" class="occasion-row">
        <InputText v-model="o.name" placeholder="Occasion name" aria-label="Occasion name" fluid />
        <Button icon="pi pi-trash" severity="danger" text rounded aria-label="Remove occasion" @click="removeOccasion(o.id)" />
      </div>
      <Button label="Add occasion" icon="pi pi-plus" severity="secondary" size="small" @click="addOccasion" />

      <h3 class="dialog-heading">LEGO set lookup</h3>
      <p class="hint">The best place for your Brickset key is <code>BRICKSET_API_KEY</code> in <code>.env.local</code> on the machine running <code>npm run dev</code> (restart after changing it): it never reaches the page. Lookups only work while the app is served by <code>npm run dev</code> or <code>npm run preview</code>.</p>
      <div class="field">
        <label for="bskey">Or paste a key here</label>
        <Password v-model="bricksetKey" input-id="bskey" :feedback="false" toggle-mask autocomplete="off" fluid />
      </div>
      <p class="hint">A key pasted here is stored only in this browser and sent only to this app's own server, which forwards it to Brickset. It is ignored when the server already has a key.</p>
      <Message v-if="!keySaved" severity="error" size="small">Could not save the key to this browser.</Message>
      <template #footer><Button label="Done" icon="pi pi-check" @click="showSettings = false" /></template>
    </Dialog>

    <Tabs v-model:value="tab" class="inputs">
      <TabList>
        <Tab value="session">Session</Tab>
        <Tab value="gifts">Gifts</Tab>
        <Tab value="paper">Paper in stock</Tab>
      </TabList>
      <TabPanels>
    <TabPanel value="session">
    <Card>
      <template #title>Wrapping session</template>
      <template #subtitle>Pick the gifts to wrap now and the occasion. The paper that fits them all and leaves the least over is suggested.</template>
      <template #content>
        <h3 class="section-heading">1. Gifts to wrap</h3>
        <DataTable v-model:selection="sessionSelection" :value="state.gifts" data-key="id" size="small" striped-rows class="table" sort-mode="single">
          <template #empty>No gifts yet. Add them in the Gifts tab.</template>
          <Column selection-mode="multiple" header-style="width: 3rem" />
          <Column header="Gift" field="name" sortable><template #body="{ data }">{{ giftName(data) }}</template></Column>
          <Column header="Giftee" field="giftee" sortable><template #body="{ data }">{{ data.giftee.trim() || '—' }}</template></Column>
          <Column :header="'Size, L × W × H (' + unit + ')'"><template #body="{ data }">{{ [data.l, data.w, data.h].map((v) => v ?? '?').join(' × ') }}</template></Column>
          <Column header="Qty" field="qty" />
        </DataTable>
        <Message v-if="incompletePicks.length" severity="warn" size="small">
          Left out until their size and quantity are filled in on the Gifts tab: {{ incompletePicks.map(giftName).join(', ') }}.
        </Message>

        <h3 class="section-heading">2. Occasion</h3>
        <Select v-model="session.occasion" :options="sessionOccasionOptions" option-label="label" option-value="value" placeholder="Pick an occasion" aria-label="Session occasion" class="occasion-pick" />

        <h3 class="section-heading">3. Paper</h3>
        <Message v-if="!settingsOk" severity="warn" size="small">Fix the settings first.</Message>
        <Message v-else-if="!giftList.length" severity="secondary" size="small">Pick at least one gift above.</Message>
        <Message v-else-if="!session.occasion" severity="secondary" size="small">Pick an occasion above.</Message>
        <Message v-else-if="!candidatePapers.length" severity="warn" size="small">
          No usable paper {{ session.occasion === 'any' ? 'in stock' : 'for ' + sessionOccasionName }}. Add some in the Paper in stock tab, or file existing paper under this occasion.
        </Message>
        <template v-else>
          <Message v-if="suggested && suggested.placed < suggested.total" severity="warn" size="small">
            No single paper {{ session.occasion === 'any' ? 'in stock' : 'for ' + sessionOccasionName }} wraps all {{ suggested.total }} gifts. The best wraps {{ suggested.placed }}. Pick fewer gifts, or wrap the rest in another session.
          </Message>
          <DataTable v-model:selection="chosenSelection" :value="fits" data-key="paper.id" selection-mode="single" :meta-key-selection="false" size="small" striped-rows class="table">
            <Column selection-mode="single" header-style="width: 3rem" />
            <Column header="Photo" header-style="width: 4rem">
              <template #body="{ data }">
                <button v-if="photos[data.paper.id]" type="button" class="thumb" title="View photo" aria-label="View pattern photo" @click.stop="viewing = data.paper.id"><img :src="photos[data.paper.id]" alt="" /></button>
                <span v-else class="hint">—</span>
              </template>
            </Column>
            <Column header="Paper">
              <template #body="{ data }">
                {{ data.paper.name }}
                <Tag v-if="data.paper.id === suggested?.paper.id && data.placed > 0" severity="success" value="Suggested" class="tag-gap" />
              </template>
            </Column>
            <Column header="Type"><template #body="{ data }">{{ kindLabel(data.paper) }}</template></Column>
            <Column header="Wraps"><template #body="{ data }">{{ data.placed }} of {{ data.total }}</template></Column>
            <Column header="Left over after"><template #body="{ data }">{{ leftText(data) }}</template></Column>
          </DataTable>
          <p v-if="chosen && suggested && chosen.paper.id !== suggested.paper.id" class="hint">
            You picked {{ chosen.paper.name }}. <Button label="Use the suggestion" link size="small" class="inline-link" @click="session.paperId = ''" />
          </p>
        </template>
      </template>
    </Card>

    <Card>
      <template #title>Results</template>
      <template #content>
        <p class="hint">Layout of the session's gifts on the chosen paper using straight cuts (strips across the paper, then along each strip). It is never worse than cutting gifts one at a time, but it is not proven optimal.</p>
        <Message v-if="!layout" severity="secondary">The plan appears here once gifts, an occasion and paper are picked above.</Message>
        <template v-else-if="layout && baseline && remnants && chosen">
          <Message v-if="layoutErrors.length" severity="error">Internal error: the layout failed validation. {{ layoutErrors.join('; ') }}</Message>

          <div class="stats">
            <div class="stat"><span class="stat-value">{{ area(layout.consumedAreaMm2) }} {{ unit }}²</span><span class="stat-label">paper used, {{ savedPct.toFixed(0) }}% less than cutting one at a time ({{ area(baseline.consumedAreaMm2) }})</span></div>
            <div class="stat"><span class="stat-value">{{ utilization(layout).toFixed(0) }}%</span><span class="stat-label">of that paper ends up on gifts (one at a time: {{ utilization(baseline).toFixed(0) }}%)</span></div>
            <div class="stat"><span class="stat-value">{{ keptPieces.count }} piece{{ keptPieces.count === 1 ? '' : 's' }}</span><span class="stat-label">worth keeping, {{ area(keptPieces.areaMm2) }} {{ unit }}²</span></div>
            <div class="stat"><span class="stat-value">{{ area(remnants.wasteAreaMm2) }} {{ unit }}²</span><span class="stat-label">discarded as waste</span></div>
          </div>

          <DataTable :value="lines" size="small" striped-rows class="table">
            <Column field="gift.name" header="Gift" />
            <Column header="Giftee"><template #body="{ data }">{{ data.giftee || '—' }}</template></Column>
            <Column header="Placed"><template #body="{ data }">{{ data.placed }} of {{ data.gift.quantity }}</template></Column>
            <Column :header="'Sheet(s), across × along (' + unit + ')'"><template #body="{ data }">{{ data.sheets.join('; ') || '—' }}</template></Column>
            <Column header="Paper"><template #body="{ data }">{{ data.rollNames.join(', ') || '—' }}</template></Column>
            <Column header="Status">
              <template #body="{ data }">
                <Tag v-if="!data.bad.length" severity="success" value="All placed" />
                <Tag v-for="u in data.bad" :key="u.reason" severity="danger" :value="u.count + ' not placed: ' + reasonText[u.reason as UnplacedReason]" class="tag-gap" />
              </template>
            </Column>
          </DataTable>

          <Message v-if="purchase" severity="warn">
            Not enough paper to wrap everything. Buying about <b>{{ d(purchase.lengthMm) }} {{ unit }}</b> more of
            "{{ purchase.rollName }}" ({{ d(purchase.rollWidthMm) }} {{ unit }} wide) would cover the rest, using your current stock first.
          </Message>

          <DataTable :value="layout.rolls" size="small" striped-rows class="table">
            <Column field="roll.name" header="Paper" />
            <Column header="Type"><template #body="{ data }">{{ kindLabel(data.roll) }}</template></Column>
            <Column header="Length used (optimized)"><template #body="{ data }">{{ d(data.usedLengthMm) }} {{ unit }}</template></Column>
            <Column header="Length used (one at a time)"><template #body="{ index }">{{ d(baseline.rolls[index]!.usedLengthMm) }} {{ unit }}</template></Column>
            <Column header="Length in stock"><template #body>{{ d(chosen.paper.lengthMm) }} {{ unit }}</template></Column>
          </DataTable>

          <Button label="I made these cuts: update my paper and gifts" icon="pi pi-check" :disabled="placedTotal === 0 || layoutErrors.length > 0" @click="confirmCuts" />
        </template>
      </template>
    </Card>

    <Card v-if="layout && baseline && remnants">
      <template #title>Cutting diagram</template>
      <template #content><CuttingDiagram :layout="layout" :gifts="giftList" :unit="state.unit" /></template>
    </Card>
    </TabPanel>

    <TabPanel value="gifts">
    <Card>
      <template #title>Gifts</template>
      <template #subtitle>Everything you have to wrap. Pick which to wrap now in the Session tab.</template>
      <template #content>
        <form class="lookup" @submit.prevent="runLookup">
          <div class="field grow">
            <label for="lookup">Add by LEGO set number</label>
            <InputText id="lookup" v-model="lookupInput" placeholder="e.g. 75192 or 75192-1" fluid />
          </div>
          <Button type="submit" :label="lookupBusy ? 'Looking up…' : 'Look up'" icon="pi pi-search" :loading="lookupBusy" :disabled="!lookupInput.trim()" />
          <Button v-if="lookupMissCode" type="button" label="Add a blank gift for this code" severity="secondary" @click="addBlankForCode" />
        </form>
        <Message v-if="lookupInput.trim() && !lookupCodeOk" severity="secondary" size="small">LEGO set numbers look like 75192 or 75192-1.</Message>
        <Message v-if="lookupMessage" severity="info" size="small" role="status">{{ lookupMessage }}</Message>

        <DataTable :value="state.gifts" data-key="id" :expanded-rows="giftExpanded" size="small" striped-rows class="table">
          <template #empty>No gifts yet. Add one below, or look one up by LEGO set number.</template>
          <Column header="Name" style="min-width: 11rem">
            <template #body="{ data }">
              <InputText v-model="data.name" aria-label="Gift name" fluid />
            </template>
          </Column>
          <Column header="Giftee" style="min-width: 9rem">
            <template #body="{ data }"><InputText v-model="data.giftee" placeholder="Who it is for" aria-label="Giftee" fluid /></template>
          </Column>
          <Column header="Length">
            <template #body="{ data }"><InputNumber v-model="data.l" :min="0" :max-fraction-digits="3" :use-grouping="false" input-class="num" aria-label="Length" /></template>
          </Column>
          <Column header="Width">
            <template #body="{ data }"><InputNumber v-model="data.w" :min="0" :max-fraction-digits="3" :use-grouping="false" input-class="num" aria-label="Width" /></template>
          </Column>
          <Column header="Height">
            <template #body="{ data }"><InputNumber v-model="data.h" :min="0" :max-fraction-digits="3" :use-grouping="false" input-class="num" aria-label="Height" /></template>
          </Column>
          <Column header="Qty">
            <template #body="{ data }"><InputNumber v-model="data.qty" :min="1" :max-fraction-digits="0" :use-grouping="false" class="qty" aria-label="Quantity" /></template>
          </Column>
          <Column header="">
            <template #body="{ data, index }">
              <div class="actions nowrap">
                <Button v-if="data.code" label="Remember" icon="pi pi-bookmark" size="small" severity="secondary" :disabled="!!giftProblem(data)" title="Save this box size for the code" @click="rememberGift(data)" />
                <Button icon="pi pi-trash" severity="danger" text rounded aria-label="Remove gift" @click="state.gifts.splice(index, 1)" />
              </div>
            </template>
          </Column>
          <template #expansion="{ data }">
            <div class="row-note">
              <span v-if="data.note" class="hint">{{ data.note }}</span>
              <Message v-if="giftProblem(data)" severity="warn" size="small">This gift is ignored: {{ giftProblem(data) }}.</Message>
            </div>
          </template>
        </DataTable>
        <Button label="Add gift" icon="pi pi-plus" severity="secondary" @click="addGift" />
      </template>
    </Card>
    </TabPanel>

    <TabPanel value="paper">
    <Card>
      <template #title>Paper in stock</template>
      <template #content>
        <SelectButton v-model="paperFilter" :options="filterOptions" option-label="label" option-value="value" :allow-empty="false" aria-label="Show paper by occasion" />
        <p v-if="paperFilter !== 'all'" class="hint">Showing {{ shownPapers.length }} of {{ state.papers.length }}.</p>
        <DataTable :value="shownPapers" data-key="id" :expanded-rows="paperExpanded" size="small" striped-rows class="table">
          <template #empty>{{ state.papers.length ? 'No paper for this occasion.' : 'No paper yet. Add a roll or a leftover sheet below.' }}</template>
          <Column header="Name" style="min-width: 10rem">
            <template #body="{ data }"><InputText v-model="data.name" aria-label="Paper name" fluid /></template>
          </Column>
          <Column header="Type" style="min-width: 10rem">
            <template #body="{ data }"><Select v-model="data.kind" :options="kindOptions" option-label="label" option-value="value" aria-label="Type" fluid /></template>
          </Column>
          <Column header="Occasion" style="min-width: 9rem">
            <template #body="{ data }"><Select :model-value="data.occasion || null" :options="occasionOptions" option-label="label" option-value="value" placeholder="None" show-clear aria-label="Occasion" fluid @update:model-value="data.occasion = $event ?? ''" /></template>
          </Column>
          <Column header="Width">
            <template #body="{ data }"><InputNumber v-model="data.width" :min="0" :max-fraction-digits="3" :use-grouping="false" input-class="num" aria-label="Width" /></template>
          </Column>
          <Column header="Length">
            <template #body="{ data }"><InputNumber v-model="data.length" :min="0" :max-fraction-digits="3" :use-grouping="false" input-class="num" aria-label="Length" /></template>
          </Column>
          <Column header="Photo">
            <template #body="{ data }">
              <div class="actions nowrap">
                <button v-if="photos[data.id]" type="button" class="thumb" title="View photo" aria-label="View pattern photo" @click="viewing = data.id"><img :src="photos[data.id]" alt="" /></button>
                <Button v-if="!photos[data.id]" icon="pi pi-camera" severity="secondary" text rounded aria-label="Add pattern photo" title="Add a photo of the pattern" @click="pickPhoto(data.id)" />
                <Button v-if="photos[data.id]" icon="pi pi-times" severity="danger" text rounded aria-label="Remove pattern photo" title="Remove photo" @click="delete photos[data.id]" />
              </div>
            </template>
          </Column>
          <Column header="">
            <template #body="{ data }">
              <div class="actions nowrap">
                <Button v-if="data.kind === 'roll'" icon="pi pi-calculator" severity="secondary" text rounded aria-label="Estimate length by weight" title="Estimate the length left by weighing the roll" @click="weighing = data" />
                <Button icon="pi pi-trash" severity="danger" text rounded aria-label="Remove paper" @click="removePaper(data.id)" />
              </div>
            </template>
          </Column>
          <template #expansion="{ data }">
            <div class="row-note">
              <Message severity="warn" size="small">This paper is ignored: {{ paperProblem(data) }}.</Message>
            </div>
          </template>
        </DataTable>
        <Message v-if="photoMessage" severity="warn" size="small" role="status">{{ photoMessage }}</Message>
        <div class="actions">
          <Button label="Add roll" icon="pi pi-plus" severity="secondary" @click="addPaper('roll')" />
          <Button label="Add leftover sheet" icon="pi pi-plus" severity="secondary" @click="addPaper('sheet')" />
          <Button label="Clear everything" icon="pi pi-times" severity="danger" text @click="resetAll" />
        </div>
      </template>
    </Card>
    </TabPanel>
      </TabPanels>
    </Tabs>

  </main>
</template>

<style>
body { margin: 0; background: var(--p-surface-100, #f4f4f5); color: var(--p-text-color, #222); font-family: system-ui, sans-serif; }
.page { max-width: 64rem; margin: 0 auto; padding: 1.5rem 1rem 3rem; display: flex; flex-direction: column; gap: 1rem; }
.page h1 { margin: 0 0 0.25rem; }
.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
.occasion-row { display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.35rem; }
.section-heading { margin: 1rem 0 0.25rem; font-size: 1rem; }
.section-heading:first-child { margin-top: 0; }
.occasion-pick { min-width: 14rem; }
.inline-link { padding: 0; vertical-align: baseline; }
.inputs .p-tabpanel { display: flex; flex-direction: column; gap: 1rem; }
.dialog-heading { margin: 0.5rem 0; font-size: 1.05rem; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 1rem; align-items: end; margin-bottom: 0.75rem; }
.field { display: flex; flex-direction: column; gap: 0.35rem; }
.field label { font-weight: 600; font-size: 0.9rem; }
.field.check { flex-direction: row; align-items: center; gap: 0.5rem; }
.field.check label { font-weight: 400; }
.field.grow { flex: 1 1 14rem; }
.lookup { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: end; margin-bottom: 0.75rem; }
.table { margin: 0.5rem 0 0.75rem; }
.actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
.hint { color: var(--p-text-muted-color, #666); font-size: 0.9rem; margin: 0.25rem 0 0.5rem; }
/* Top-align cells so a note under one input does not push that input out of line with the rest of the row. */
.table td { vertical-align: top; }
.table .p-inputnumber { width: 5.5rem; }
.table .p-inputnumber.qty { width: 4rem; }
.table .p-inputnumber-input { width: 100%; }
.actions.nowrap { flex-wrap: nowrap; }
.row-note { display: flex; flex-direction: column; gap: 0.35rem; padding: 0.1rem 0.25rem; }
.row-note .hint { margin: 0; }
.row-note .p-message { margin: 0; }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 0.75rem; margin: 0.75rem 0; }
.stat { background: var(--p-surface-50, #fafafa); border: 1px solid var(--p-content-border-color, #ddd); border-radius: var(--p-content-border-radius, 8px); padding: 0.75rem; display: flex; flex-direction: column; gap: 0.25rem; }
.stat-value { font-size: 1.35rem; font-weight: 700; }
.stat-label { color: var(--p-text-muted-color, #666); font-size: 0.85rem; }
.thumb { padding: 0; border: 1px solid var(--p-content-border-color, #ddd); border-radius: 6px; background: none; cursor: pointer; line-height: 0; }
.thumb img { width: 2.75rem; height: 2.75rem; object-fit: cover; border-radius: 5px; }
.photo-large { display: block; max-width: 100%; margin: 0 auto; border-radius: 6px; }
.tag-gap { margin: 0 0.25rem 0.25rem 0; }
.p-message { margin: 0.5rem 0; }
</style>
