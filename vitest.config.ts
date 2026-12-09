import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// テストは、Cloudflare の仕組みを通さずに動かす（vite.config.ts とは別の設定）。
export default defineConfig({
  plugins: [react()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'worker/**/*.test.ts', 'shared/**/*.test.ts'],
  },
})
