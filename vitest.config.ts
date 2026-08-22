import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    restoreMocks: true,
    // PGlite needs real timers and a node environment; those suites opt in per file.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // next-auth imports "next/server" via package exports; Vite must resolve it rather
    // than Node's ESM loader, which cannot read Next's export map for an external dep.
    server: { deps: { inline: [/next-auth/, /@auth\/core/, /@auth\/drizzle-adapter/] } },
  },
})
