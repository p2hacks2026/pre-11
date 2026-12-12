import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

import { cloudflare } from "@cloudflare/vite-plugin";

// scripts/screens.mjs は、見本のデータが手元のデータに混ざらないように、一時の置き場所を SCREENS_STATE で渡す
const screensState = process.env.SCREENS_STATE

// https://vite.dev/config/
export default defineConfig({
  // この道具自身を HTML 1枚にして動かす時（templates/screens/single-html.mjs が VITE_SCREENS を立てる）だけ、
  // 代わりの /api/ と見本のデータを入れる（src/main.tsx）。立っていない時は '' にして、入れない
  define: { 'import.meta.env.VITE_SCREENS': JSON.stringify(process.env.VITE_SCREENS ?? '') },
  plugins: [react(), cloudflare(screensState ? { persistState: { path: screensState } } : {})],
})
