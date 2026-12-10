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
    // 押せる物は、「GitHub でログイン」「取り込む」「閉じる」の3つだけ
    const buttons = html.match(/<button\b[^>]*>[^<]*<\/button>/g) ?? []
    expect(buttons).toHaveLength(2)
    expect(html.match(/<a\b/g) ?? []).toHaveLength(1)
    for (const text of ['コミット', 'プルリク', 'PR', 'push', 'プッシュ']) {
      expect(html, text).not.toContain(text)
    }
  })
})
