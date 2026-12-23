import { definePreset } from '@primeuix/themes'
import Aura from '@primeuix/themes/aura'
import 'primeicons/primeicons.css'
import PrimeVue from 'primevue/config'
import { createApp } from 'vue'
import App from './App.vue'
import './christmas.css'
import { useChristmasTheme } from './season'

/** Aura with a red accent: buttons, checkboxes and selections go Christmas red. */
const ChristmasPreset = definePreset(Aura, {
  semantic: {
    primary: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => [n, `{red.${n}}`])),
  },
})

// Decided once, when the page opens.
const christmas = useChristmasTheme(location.search)
document.documentElement.classList.toggle('theme-christmas', christmas)

createApp(App)
  .use(PrimeVue, {
    theme: {
      preset: christmas ? ChristmasPreset : Aura,
      // Light only for now: the cutting diagram and a few notes use fixed light colors.
      options: { darkModeSelector: '.app-dark' },
    },
  })
  .mount('#app')
