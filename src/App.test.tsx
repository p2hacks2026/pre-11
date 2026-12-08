import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'

// 8つの画面の行き先が、どれも、その画面のページにつながっている事を確かめる。
const routes = [
  ['/', 'home'],
  ['/name', 'name'],
  ['/new', 'new'],
  ['/github', 'github'],
  ['/help', 'help'],
  ['/review/abc123', 'review'],
  ['/review/abc123/detail/1', 'detail'],
  ['/review/abc123/history', 'history'],
] as const

describe('行き先', () => {
  it.each(routes)('%s は、画面 %s を出す', (path, screen) => {
    const html = renderToString(
      <StaticRouter location={path}>
        <App />
      </StaticRouter>,
    )
    expect(html).toContain(`data-screen="${screen}"`)
  })
})
