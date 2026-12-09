import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'

const html = renderToString(
  <StaticRouter location="/">
    <App />
  </StaticRouter>,
)
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「はじめ」', () => {
  it('仕様書の表の「見える物」（「新しく始める」、合言葉の欄、「途中の場を開く」、「使い方」）が出る', () => {
    for (const text of ['新しく始める', '合言葉', '途中の場を開く', '使い方']) {
      expect(html, text).toContain(text)
    }
    for (const part of ['start-new', 'passphrase', 'open-place', 'help']) {
      expect(count(part), part).toBe(1)
    }
    expect(html).toMatch(/<button[^>]*>途中の場を開く<\/button>/)
  })

  it('「新しく始める」を押すと、新しく始めるへ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/new"[^>]*>新しく始める<\/a>/)
  })

  it('「使い方」を押すと、使い方へ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/help"[^>]*>使い方<\/a>/)
  })

  it('自分が作った場の一覧は、出ない', () => {
    // 行き先は、新しく始めると使い方の2つだけ（場へのリンクは無い）
    const links = html.match(/<a\b[^>]*href="[^"]*"/g) ?? []
    expect(links).toHaveLength(2)
    expect(html).not.toMatch(/href="\/review/)
    expect(html).not.toMatch(/<(ul|ol|table)\b/)
    // 入れられる欄は、合言葉の1つだけ
    const inputs = html.match(/<input\b[^>]*>/g) ?? []
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toContain('name="passphrase"')
  })
})
