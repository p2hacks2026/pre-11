import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { cloudflare } from "@cloudflare/vite-plugin";

// scripts/screens.mjs は、見本のデータが手元のデータに混ざらないように、一時の置き場所を SCREENS_STATE で渡す
const screensState = process.env.SCREENS_STATE

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cloudflare(screensState ? { persistState: { path: screensState } } : {})],
})
