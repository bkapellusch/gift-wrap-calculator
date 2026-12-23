<script setup lang="ts">
import Button from 'primevue/button'
import Dialog from 'primevue/dialog'
import InputNumber from 'primevue/inputnumber'
import Message from 'primevue/message'
import Select from 'primevue/select'
import { computed, ref, watch } from 'vue'
import { estimateRollLength } from './engine/weigh'
import { fromMm, toMm, type Unit } from './engine/units'
import type { PaperRow, WeighNotes } from './model'

const props = defineProps<{ paper: PaperRow | null; unit: Unit }>()
const emit = defineEmits<{
  close: []
  /** The chosen length in mm, the sample and core to remember for next time, and whether this is the cautious low end (round down). */
  apply: [lengthMm: number, notes: WeighNotes, cautious: boolean]
}>()

const sampleW = ref<number | null>(null)
const sampleL = ref<number | null>(null)
const sampleG = ref<number | null>(null)
const coreG = ref<number | null>(null)
const rollG = ref<number | null>(null)
const step = ref(1)
const stepOptions = [
  { label: '0.01 g', value: 0.01 },
  { label: '0.1 g', value: 0.1 },
  { label: '1 g (typical kitchen scale)', value: 1 },
  { label: '5 g', value: 5 },
]

const round2 = (v: number) => Math.round(v * 100) / 100
const toDisplay = (mm: number | null) => (mm === null ? null : round2(fromMm(mm, props.unit)))

// Load what was remembered for this roll each time the dialog opens on one.
watch(
  () => props.paper,
  (p) => {
    if (!p) return
    sampleW.value = toDisplay(p.weigh.sampleWidthMm)
    sampleL.value = toDisplay(p.weigh.sampleLengthMm)
    sampleG.value = p.weigh.sampleGrams
    coreG.value = p.weigh.coreGrams
    rollG.value = null
  },
  { immediate: true },
)

const result = computed(() => {
  const p = props.paper
  if (!p) return undefined
  const need = [sampleW.value, sampleL.value, sampleG.value, coreG.value, rollG.value]
  if (need.some((v) => v === null)) return undefined // not filled in yet: say nothing rather than scold
  return estimateRollLength({
    sampleWidthMm: toMm(sampleW.value!, props.unit),
    sampleLengthMm: toMm(sampleL.value!, props.unit),
    sampleGrams: sampleG.value!,
    rollGrams: rollG.value!,
    coreGrams: coreG.value!,
    rollWidthMm: toMm(p.width ?? 0, props.unit),
    scaleStepGrams: step.value,
  })
})

const show = (mm: number) => `${round2(fromMm(mm, props.unit))} ${props.unit}`
const notes = (): WeighNotes => ({
  sampleWidthMm: sampleW.value === null ? null : toMm(sampleW.value, props.unit),
  sampleLengthMm: sampleL.value === null ? null : toMm(sampleL.value, props.unit),
  sampleGrams: sampleG.value,
  coreGrams: coreG.value,
})
function useEstimate() {
  if (result.value?.ok) emit('apply', result.value.lengthMm, notes(), false)
}
function useLowEnd() {
  if (result.value?.ok) emit('apply', result.value.lowMm, notes(), true)
}
</script>

<template>
  <Dialog :visible="!!paper" modal dismissable-mask :header="`Estimate length of ${paper?.name || 'this roll'} by weight`" :style="{ width: '36rem' }" :breakpoints="{ '640px': '95vw' }" @update:visible="(v: boolean) => !v && emit('close')">
    <ol class="steps">
      <li>Cut a clean, flat, single-layer <b>sample</b> from the paper (no tape) and measure it. Bigger is better: a 20 × 30 cm piece, or a few layers stacked.</li>
      <li>Weigh the sample, then the <b>empty cardboard core</b> by itself.</li>
      <li>Weigh the whole <b>roll</b>, core included.</li>
    </ol>

    <div class="grid">
      <div class="field">
        <label for="sw">Sample width</label>
        <InputNumber v-model="sampleW" input-id="sw" :min="0" :max-fraction-digits="2" :use-grouping="false" :suffix="' ' + unit" fluid />
      </div>
      <div class="field">
        <label for="sl">Sample length</label>
        <InputNumber v-model="sampleL" input-id="sl" :min="0" :max-fraction-digits="2" :use-grouping="false" :suffix="' ' + unit" fluid />
      </div>
      <div class="field">
        <label for="sg">Sample weight</label>
        <InputNumber v-model="sampleG" input-id="sg" :min="0" :max-fraction-digits="2" :use-grouping="false" suffix=" g" fluid />
      </div>
      <div class="field">
        <label for="cg">Empty core weight</label>
        <InputNumber v-model="coreG" input-id="cg" :min="0" :max-fraction-digits="2" :use-grouping="false" suffix=" g" fluid />
      </div>
      <div class="field">
        <label for="rg">Roll weight, with core</label>
        <InputNumber v-model="rollG" input-id="rg" :min="0" :max-fraction-digits="2" :use-grouping="false" suffix=" g" fluid />
      </div>
      <div class="field">
        <label for="st">Smallest step on your scale</label>
        <Select v-model="step" input-id="st" :options="stepOptions" option-label="label" option-value="value" fluid />
      </div>
    </div>
    <p class="hint">Most kitchen scales have a button to switch between ounces and grams. The sample and core are remembered for this roll, so next time you only need to weigh the roll. Roll width comes from the paper table ({{ paper?.width ?? '?' }} {{ unit }}).</p>

    <template v-if="result">
      <Message v-if="!result.ok" severity="warn">{{ result.message }}</Message>
      <template v-else>
        <Message severity="success">
          About <b>{{ show(result.lengthMm) }}</b> left, somewhere between {{ show(result.lowMm) }} and {{ show(result.highMm) }}.
          <span class="hint">The paper weighs {{ Math.round(result.gsm) }} g/m² and {{ Math.round(result.paperGrams) }} g of it is on the roll.</span>
        </Message>
        <Message v-for="(w, i) in result.warnings" :key="i" severity="warn" size="small">{{ w }}</Message>
      </template>
    </template>

    <template #footer>
      <Button label="Cancel" severity="secondary" text @click="emit('close')" />
      <Button label="Use the low end" severity="secondary" :disabled="!result?.ok" title="Plan with the shortest length that is still consistent with your readings" @click="useLowEnd" />
      <Button label="Use the estimate" icon="pi pi-check" :disabled="!result?.ok" @click="useEstimate" />
    </template>
  </Dialog>
</template>

<style scoped>
.steps { margin: 0 0 1rem; padding-left: 1.25rem; display: flex; flex-direction: column; gap: 0.35rem; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 1rem; margin-bottom: 0.5rem; }
.field { display: flex; flex-direction: column; gap: 0.35rem; }
.field label { font-weight: 600; font-size: 0.9rem; }
.hint { color: var(--p-text-muted-color, #666); font-size: 0.9rem; }
</style>
