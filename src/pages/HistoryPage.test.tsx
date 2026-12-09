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
const html = render('/review/abc123/history')
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「変更の履歴」', () => {
  it('一覧の置き場所と「閉じる」ボタンが出る', () => {
    expect(count('rows')).toBe(1)
    expect(count('close')).toBe(1)
    expect(html).toContain('閉じる')
  })

  it('一覧の行には、いつ、誰が、何をしたかが出る', () => {
    const rows = count('row')
    expect(rows).toBeGreaterThanOrEqual(1)
    expect(count('row-when')).toBe(rows)
    expect(count('row-who')).toBe(rows)
    expect(count('row-what')).toBe(rows)
  })

  it('一覧は、新しい順に並ぶ', () => {
    const times = [...html.matchAll(/<time[^>]*dateTime="([^"]+)"/gi)].map((match) => match[1])
    expect(times.length).toBeGreaterThanOrEqual(2)
    expect(times).toEqual([...times].sort().reverse())
  })

  it('「閉じる」を押すと、レビューの場へ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/review\/abc123"[^>]*>閉じる<\/a>/)
  })

  it('前の状態に戻すボタンと、行を消すボタンは、出ない', () => {
    // 押せる物は、「閉じる」の1つだけ
    expect(html).not.toMatch(/<button\b/)
    expect(html.match(/<a\b/g) ?? []).toHaveLength(1)
    for (const text of ['戻す', '消す', '削除']) {
      expect(html, text).not.toContain(text)
    }
  })

  it('場の番号に # が入っていても、「閉じる」の行き先が壊れない', () => {
    expect(render('/review/a%23b/history')).toContain('href="/review/a%23b"')
  })
})
