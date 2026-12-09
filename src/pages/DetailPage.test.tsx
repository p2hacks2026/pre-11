import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'

const render = (path: string) =>
  renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )
const html = render('/review/abc123/detail/3')
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「気づきの詳細」', () => {
  it('仕様書の表の「見える物」の置き場所が出る', () => {
    for (const text of ['気づき 3', '置いた人', '「!」の数', '「!」を足す', '答え', '答えを描く', '一言', '答えとして置く', '閉じる']) {
      expect(html, text).toContain(text)
    }
    for (const part of ['notice-number', 'versions', 'notice-word', 'notice-author', 'bang-count', 'add-bang', 'answers', 'draw-answer', 'word', 'place-answer', 'close']) {
      expect(count(part), part).toBe(1)
    }
  })

  it('いちばん古い版と、いちばん新しい版の画面が並び、どちらにも気づきの線が出る', () => {
    expect(count('version')).toBe(2)
    expect(count('version-screen')).toBe(2)
    expect(count('lines')).toBe(2)
    expect(html).toContain('版 1')
    expect(html).toContain('版 2')
  })

  it('答えには、一言と、置いた人の名前が出る', () => {
    expect(count('answer')).toBeGreaterThanOrEqual(1)
    expect(html).toContain('答えた人の名前')
  })

  it('「閉じる」を押すと、レビューの場へ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/review\/abc123"[^>]*>閉じる<\/a>/)
  })

  it('「明かりを点ける」ボタンと「明かりを消す」ボタンは、同時には出ない', () => {
    expect(count('light-on') + count('light-off')).toBe(1)
    expect(html.includes('明かりを点ける') && html.includes('明かりを消す')).toBe(false)
  })

  it('場の番号に # が入っていても、「閉じる」の行き先が壊れない', () => {
    expect(render('/review/a%23b/detail/1')).toContain('href="/review/a%23b"')
  })
})
