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
const html = render('/review/abc123')
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「レビューの場」', () => {
  it('仕様書の表の「見える物」の置き場所が出る', () => {
    for (const text of [
      '気づきの数',
      '明かりが点いた数',
      '付いてこなかった気づきの数',
      '場の URL',
      '場の合言葉',
      '新しい版があります',
      '描く',
      '触る',
      '1つ戻す',
      '一言',
      '気づきとして置く',
      '直した画面を足す',
      '変更の履歴',
      '版 1',
    ]) {
      expect(html, text).toContain(text)
    }
    for (const part of ['board', 'version', 'version-heading', 'version-screen', 'lines', 'word']) {
      expect(count(part), part).toBe(1)
    }
    expect(html).toContain('/review/abc123</dd>')
  })

  it('ペンの色は6つ、太さは3つから選べる形で出る', () => {
    expect(html.split('name="pen-color"').length - 1).toBe(6)
    expect(html.split('name="pen-width"').length - 1).toBe(3)
  })

  it('開いた時は、描いた線は1本も無い（置く前の線は、描いた端末の中だけにある）', () => {
    expect(count('line')).toBe(0)
  })

  it('「!」の印は、消えた見た目と点いた見た目が出て、押すと気づきの詳細へ移る', () => {
    expect(count('mark')).toBe(2)
    expect(html).toContain('mark-off.png')
    expect(html).toContain('mark-on.png')
    expect(html).toContain('href="/review/abc123/detail/1"')
    expect(html).toContain('href="/review/abc123/detail/2"')
  })

  it('「変更の履歴」を押すと、変更の履歴へ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/review\/abc123\/history"[^>]*>変更の履歴<\/a>/)
  })

  it('ペンの色は、色の名前で選べる', () => {
    for (const name of ['赤', 'だいだい', '黄', '緑', '青', '黒']) {
      expect(html, name).toContain(`aria-label="${name}"`)
    }
  })

  it('場の番号に # が入っていても、行き先が壊れない', () => {
    const encoded = render('/review/a%23b')
    expect(encoded).toContain('href="/review/a%23b/history"')
    expect(encoded).toContain('href="/review/a%23b/detail/1"')
    expect(encoded).toContain('/review/a%23b</dd>')
  })

  it('この Issue で出さない物と、作らないものは、出ない', () => {
    for (const text of ['最新を取り込む', '?', '？', '隠す']) {
      expect(html, text).not.toContain(text)
    }
  })
})
