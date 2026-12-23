import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import { bricksetMiddleware, PROXY_PATH } from './server/bricksetProxy'

export default defineConfig(({ mode }) => {
  // Read at request time from .env.local on this machine. Not VITE_-prefixed, so it never reaches the browser bundle.
  const env = loadEnv(mode, '.', '')
  const middleware = bricksetMiddleware(() => env.BRICKSET_API_KEY ?? '')
  return {
    plugins: [
      vue(),
      {
        name: 'brickset-lookup',
        configureServer: (s) => void s.middlewares.use(PROXY_PATH, middleware),
        configurePreviewServer: (s) => void s.middlewares.use(PROXY_PATH, middleware),
      },
    ],
    // Keep vitest out of node_modules/.vite, which a running dev server also uses.
    // Sharing it made every test file fail with "Cannot read properties of undefined (reading 'config')".
    ...(mode === 'test' ? { cacheDir: 'node_modules/.vitest-vite' } : {}),
    test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
  }
})
