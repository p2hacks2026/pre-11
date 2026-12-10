import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'

const html = renderToString(
  <StaticRouter location="/github">
    <App />
  </StaticRouter>,
)
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「GitHub から選ぶ」', () => {
  it('仕様書の表の「見える物」の置き場所が出る', () => {
    for (const part of ['login', 'repos', 'branch', 'files', 'private-note', 'import', 'close']) {
      expect(count(part), part).toBe(1)
    }
    for (const text of ['GitHub でログイン', '取り込む', '閉じる']) {
      expect(html, text).toContain(text)
    }
    expect(count('repo')).toBeGreaterThanOrEqual(1)
    expect(count('file')).toBeGreaterThanOrEqual(1)
  })

  it('「閉じる」を押すと、新しく始めるへ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/new"[^>]*>閉じる<\/a>/)
  })

  it('リポジトリに書き込む操作（コミット、PR を作る）のボタンは、出ない', () => {
    // 押せる物（button と a）の名前を、中の部品の有る無しに関わらず読む。名前は、この3つだけ
    const controls = [...html.matchAll(/<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((match) =>
      match[2].replace(/<[^>]*>/g, '').trim(),
    )
    expect(controls.sort()).toEqual(['GitHub でログイン', '取り込む', '閉じる'].sort())
    expect(html.match(/<(button|a)\b/g) ?? []).toHaveLength(3)
  })

  it('動きがまだ無い見本は、押せない（押せるのは「閉じる」だけ）', () => {
    for (const part of ['login', 'repos', 'branch', 'files', 'import']) {
      expect(html, part).toMatch(new RegExp(`<[a-z]+\\b[^>]*data-part="${part}"[^>]*\\bdisabled=""`))
    }
    expect(html).not.toMatch(/<a\b[^>]*data-part="close"[^>]*disabled/)
  })
})
