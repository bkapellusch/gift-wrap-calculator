import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'
import { bricksetMiddleware, PROXY_PATH } from './server/bricksetProxy'
import { UPCITEMDB_PROXY_PATH, upcitemdbMiddleware } from './server/upcitemdbProxy'

export default defineConfig(({ mode }) => {
  // Read at request time from .env.local on this machine. Not VITE_-prefixed, so it never reaches the browser bundle.
  const env = loadEnv(mode, '.', '')
  const middleware = bricksetMiddleware(() => env.BRICKSET_API_KEY ?? '')
  const upc = upcitemdbMiddleware()
  return {
    plugins: [
      vue(),
      {
        name: 'product-lookup',
        configureServer: (s) => void s.middlewares.use(PROXY_PATH, middleware).use(UPCITEMDB_PROXY_PATH, upc),
        configurePreviewServer: (s) => void s.middlewares.use(PROXY_PATH, middleware).use(UPCITEMDB_PROXY_PATH, upc),
      },
    ],
    // Keep vitest out of node_modules/.vite, which a running dev server also uses.
    // Sharing it made every test file fail with "Cannot read properties of undefined (reading 'config')".
    ...(mode === 'test' ? { cacheDir: 'node_modules/.vitest-vite' } : {}),
    test: { include: ['src/**/*.test.ts', 'server/**/*.test.ts'] },
  }
})
