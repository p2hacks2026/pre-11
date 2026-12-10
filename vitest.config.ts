import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// テストは、Cloudflare の仕組みを通さずに動かす（vite.config.ts とは別の設定）。
export default defineConfig({
  plugins: [react()],
  // 試験の材料の zip（src/kotlin/testdata/）を、読み込めるようにする
  assetsInclude: ['**/*.zip'],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'worker/**/*.test.ts', 'shared/**/*.test.ts'],
  },
})
