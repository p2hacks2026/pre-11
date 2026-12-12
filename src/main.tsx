import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App.tsx'

async function start() {
  // この道具自身を、HTML 1枚にして動かす時だけ（templates/screens/single-html.mjs が VITE_SCREENS を立てる）。
  // vite.config.ts が、立っていない時は '' に置き換えるので、ふつうの組み立てには、この中の物は入らない
  if (import.meta.env.VITE_SCREENS) {
    try {
      await (await import('./live-self/start.ts')).startLiveSelf()
    } catch (error) {
      // 代わりの物が動かせなくても、画面は出す（名前の画面までは出る）
      console.error(error)
    }
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  )
}

void start()
