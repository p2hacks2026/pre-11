import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'

const openHome = (storedName: string | null) => {
  const localStorage = {
    getItem: () => storedName,
    setItem: () => {},
  }
  vi.stubGlobal('window', { localStorage })
  // Navigate は、サーバーの側では移らず、何も出さない（その注意の文は、ここでは出さない）
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  return renderToString(
    <StaticRouter location="/">
      <App />
    </StaticRouter>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('はじめの画面と、名前', () => {
  it('名前を入れていない端末では、はじめの画面は出ない（名前を入れる画面へ移る）', () => {
    expect(openHome(null)).not.toContain('data-screen="home"')
  })

  it('名前を入れてある端末では、はじめの画面が出る', () => {
    expect(openHome('さいぞう')).toContain('data-screen="home"')
  })
})
