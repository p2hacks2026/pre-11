// 動く HTML の入り口。製品の画面（src/App.tsx）を、そのまま使う。src/main.tsx との違いは、行き先を URL ではなく
// メモリの中で持つこと（閉じた枠の中では、URL が使えない）。
import './setup.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import App from '../../src/App.tsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MemoryRouter initialEntries={[window.__LIVE__.start]}>
      <App />
    </MemoryRouter>
  </StrictMode>,
)
