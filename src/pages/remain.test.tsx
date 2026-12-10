import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place, Version } from '../api/places.ts'
import App from '../App.tsx'
import { DetailView } from './DetailPage.tsx'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「残る」（6版）。置いた気づき、ミニスペースの絵、答え、一言、足した版を、消す操作・変える操作は、どの画面にも無い。
// 「直す!」が付いた後も、気づきの線と印とカードは、レビューの場に出ている

const lineAt = (x: number) => [{ color: '#e53935', width: 2, points: [[x, 20], [x + 5, 40]] as [number, number][] }]
const sketch = [{ color: '#1e88e5', width: 4, points: [[0, 0], [50, 75]] as [number, number][] }]
const notice = (number: number, more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines: lineAt(number * 20),
  word: `一言 ${number}`,
  createdAt: '',
  createdBy: '見る人',
  lit: false,
  fixed: false,
  bangs: 1,
  sketch,
  answers: [{ number: 1, versionNumber: 1, lines: lineAt(60), word: '直します', createdAt: '', createdBy: '答える人' }],
  ...more,
})
const version = (number: number): Version => ({ number, kind: 'image', fileName: 'a.png', fileUrl: `/api/places/abc123/versions/${number}/file`, createdAt: '', createdBy: '作る人' })
const placeWith = (notices: Notice[], versions = [version(1)]): Place => ({ id: 'abc123', createdAt: '', createdBy: '作る人', versions, notices })

const app = (path: string) =>
  renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )
const review = (place: Place) =>
  renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )
const detail = (place: Place, noticeId: string) =>
  renderToString(
    <StaticRouter location={`/review/abc123/detail/${noticeId}`}>
      <DetailView placeId="abc123" noticeId={noticeId} place={place} loading={false} />
    </StaticRouter>,
  )

/** 押せる物（ボタンとリンク）の、文字と、読み上げの名前 */
function controlsOf(html: string): string[] {
  const tags = html.match(/<(button|a)\b[^>]*>[\s\S]*?<\/\1>/g) ?? []
  return tags.map((tag) => {
    const label = /aria-label="([^"]*)"/.exec(tag)?.[1] ?? ''
    const title = /title="([^"]*)"/.exec(tag)?.[1] ?? ''
    return `${tag.replace(/<[^>]*>/g, '')} ${label} ${title}`.trim()
  })
}
const forbidden = ['消す', '削除', '取り消', '編集', '書き換', '変更する', '前の版に戻す']

describe('置いた物を消す・変える操作は、どの画面にも無い（決まり「残る」・AT-1）', () => {
  const pages = ['/', '/name', '/new', '/github', '/help', '/review/abc123', '/review/abc123/detail/3', '/review/abc123/history']
  for (const path of pages) {
    it(`${path} の押せる物に、消す・変える操作が無い`, () => {
      const controls = controlsOf(app(path))
      // 押せる物を、拾えている事（拾えていないと、何も見ずに通ってしまう）
      expect(controls.length, path).toBeGreaterThan(0)
      for (const word of forbidden) {
        expect(controls.filter((text) => text.includes(word)), `${path} の「${word}」`).toEqual([])
      }
    })
  }

  it('置いた気づきと答えがあるレビューの場と、気づきの詳細にも、消す・変える操作が無い', () => {
    const place = placeWith([notice(1), notice(2, { fixed: true, lit: true, bangs: 2 })])
    for (const html of [review(place), detail(place, '1'), detail(place, '2')]) {
      const controls = controlsOf(html)
      expect(controls.length).toBeGreaterThan(0)
      for (const word of forbidden) expect(controls.filter((text) => text.includes(word)), word).toEqual([])
    }
  })

  it('気づきの詳細で、置いた気づきの一言と線と絵は、文字と絵として出るだけ。書き込める欄は、答えの一言の1つだけ', () => {
    const html = detail(placeWith([notice(1)]), '1')
    expect(html).toMatch(/data-part="notice-word"[^>]*>一言 1</)
    // 書き込める欄（input と textarea）は、答えの一言（data-part="word"）だけ
    const fields = html.match(/<(input|textarea)\b[^>]*>/g) ?? []
    expect(fields).toHaveLength(1)
    expect(fields[0]).toContain('data-part="word"')
    // 置いた絵を、なぞって描き足す所（置く前のミニスペース）は出ない
    expect(html).not.toContain('data-part="sketch-area"')
  })
})

describe('「直す!」が付いた後も、気づきの線と印とカードは、レビューの場に出ている（決まり「残る」・AT-3）', () => {
  const marksOf = (html: string) => html.match(/<a\b[^>]*data-part="mark"[^>]*>/g) ?? []
  const cardsOf = (html: string) => html.match(/<li[^>]*data-part="card"[\s\S]*?<\/li>/g) ?? []
  const linesOf = (html: string) => (html.match(/data-part="line"/g) ?? []).length

  it('いちばん新しい版で「直す!」を付けた気づきも、線・印・カード（一言と絵）が出る。明かりが点いていても同じ', () => {
    for (const more of [{ fixed: true }, { fixed: true, lit: true, bangs: 2 }]) {
      const html = review(placeWith([notice(1, more)]))
      const [mark] = marksOf(html)
      expect(mark).toContain('data-notice="1"')
      expect(mark).toContain('data-fixed="true"')
      expect(linesOf(html)).toBe(1)
      const [card] = cardsOf(html)
      expect(card).toContain('data-notice="1"')
      expect(card).toMatch(/data-part="card-word"[^>]*>一言 1</)
      expect(card).toContain('data-part="sketch"')
    }
  })

  it('「直す!」を付けた後に版を足すと、その気づきは前の版に残り、線・印・カードが、前の版の所に出る', () => {
    const fixed = notice(1, { fixed: true, appearances: [{ versionNumber: 1, move: { sx: 1, sy: 1, tx: 0, ty: 0 } }] })
    const html = review(placeWith([fixed], [version(1), version(2)]))
    const [first, latest] = html.split('data-part="version"').slice(1)
    expect(marksOf(first)).toHaveLength(1)
    expect(marksOf(first)[0]).toContain('data-fixed="true"')
    expect(linesOf(first)).toBe(1)
    expect(cardsOf(first)).toHaveLength(1)
    expect(marksOf(latest)).toHaveLength(0)
    expect(cardsOf(latest)).toHaveLength(0)
  })
})
