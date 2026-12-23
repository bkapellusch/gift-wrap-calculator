import Aura from '@primeuix/themes/aura'
import 'primeicons/primeicons.css'
import PrimeVue from 'primevue/config'
import { createApp } from 'vue'
import App from './App.vue'

createApp(App)
  .use(PrimeVue, {
    theme: {
      preset: Aura,
      // Light only for now: the cutting diagram and a few notes use fixed light colors.
      options: { darkModeSelector: '.app-dark' },
    },
  })
  .mount('#app')
