import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place, Version } from '../api/places.ts'
import App from '../App.tsx'
import { DetailView } from './DetailPage.tsx'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「残る」（7版）。置いた気づき、一言、返信、ミニメモの線、足した版を、消す操作・変える操作は、どの画面にも無い。
// 解決した気づきは、レビューの場からは無くなるが、消えてはいない（夜の街の窓から見られる。窓は Issue #132）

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
    for (const html of [review(place), detail(place, '2')]) {
      const controls = controlsOf(html)
      expect(controls.length).toBeGreaterThan(0)
      for (const word of forbidden) expect(controls.filter((text) => text.includes(word)), word).toEqual([])
    }
  })

  // 言葉で探すだけだと、「除去」のような言い方の消すボタンを見逃すので、押せる物を、部品の名前で、決まった物だけに限る
  it('置いた物があるレビューの場と、気づきの詳細で、押せる物は、決まった物だけ。カードと答えには、消す・変える物を置かない', () => {
    /** 押せる物（ボタン・リンク・入力の欄）の部品の名前。名前の無い入力の欄は、type を出す */
    const partsOf = (html: string) =>
      (html.match(/<(button|a|input|textarea|select)\b[^>]*>/g) ?? []).map(
        (tag) => /data-part="([^"]*)"/.exec(tag)?.[1] ?? `${/^<(\w+)/.exec(tag)?.[1]}:${/type="([^"]*)"/.exec(tag)?.[1] ?? ''}`,
      )
    const place = placeWith([notice(1), notice(2, { fixed: true, lit: true, bangs: 2 })])

    // レビューの場: 履歴・「画面が新しくなりました」・電球・カード・「気づきを追加」・タブと「＋」・カードの「たしかに」「返信」「ほか N 件の返信を表示」「相談」「解決」（どれも、足すだけ）
    // 「ぜんぶしまう」「ぜんぶ開く」は、この画面の見え方を変えるだけ。道具の名前は、はじめへ移るだけ（決まり「はじめに戻る」）
    const reviewHtml = review(place)
    const reviewAllowed = ['history', 'new-version-notice', 'bulb', 'card-select', 'card-bang', 'card-reply', 'card-memo', 'card-open', 'card-more', 'work-start', 'card-consult', 'card-solve', 'card-withdraw', 'place-url-copy', 'add-notice', 'tab', 'tab-plus', 'lit-count', 'edit-name', 'close-all', 'open-all', 'toggle-bulbs', 'toggle-links', 'ai-handoff', 'brand', 'kurame', 'sound-toggle']
    expect(partsOf(reviewHtml).filter((part) => !reviewAllowed.includes(part))).toEqual([])
    const cards = reviewHtml.match(/<li[^>]*data-part="card"[\s\S]*?<\/li>/g) ?? []
    expect(cards).toHaveLength(1)
    for (const card of cards) expect([...new Set(partsOf(card))].sort()).toEqual(['card-bang', 'card-consult', 'card-memo', 'card-more', 'card-open', 'card-reply', 'card-select', 'card-solve', 'card-withdraw', 'work-start'])

    // 気づきの詳細: 閉じる、だけ。返信の所には、押せる物が無い
    const detailHtml = detail(place, '2')
    expect(partsOf(detailHtml)).toEqual(['close'])
    const answers = /data-part="answers"[\s\S]*?<\/ol>/.exec(detailHtml)?.[0] ?? ''
    expect(answers).toContain('直します')
    expect(partsOf(answers)).toEqual([])
  })

  it('気づきの詳細で、置いた気づきの一言と絵は、文字と絵として出るだけ。書き込める欄は無い', () => {
    const html = detail(placeWith([notice(1, { fixed: true })]), '1')
    expect(html).toMatch(/data-part="notice-word"[^>]*>一言 1</)
    expect(html.match(/<(input|textarea)\b[^>]*>/g)).toBeNull()
    // 置いた絵を、なぞって描き足す所（置く前のミニスペース）は出ない
    expect(html).not.toContain('data-part="sketch-area"')
  })
})

describe('解決した気づきは、レビューの場からは無くなるが、消えてはいない（決まり「残る」・AT-3）', () => {
  const bulbsOf = (html: string) => html.match(/<button\b[^>]*data-part="bulb"[^>]*>/g) ?? []
  const cardsOf = (html: string) => html.match(/<li[^>]*data-part="card"[\s\S]*?<\/li>/g) ?? []

  it('解決した気づき（7版より前の「直す!」が付いた物も）の電球とカードは、レビューの場に出ない。灯った明かりの数には数える', () => {
    const html = review(placeWith([notice(1, { fixed: true }), notice(2)]))
    expect(bulbsOf(html).map((bulb) => /data-notice="(\d+)"/.exec(bulb)?.[1])).toEqual(['2'])
    expect(cardsOf(html)).toHaveLength(1)
    expect(/data-part="lit-count"[^>]*>(\d+)</.exec(html)?.[1]).toBe('1')
  })

  it('解決した気づきも、場の中に残っていて、気づきの詳細を開くと、一言と答えが出る', () => {
    const html = detail(placeWith([notice(1, { fixed: true })]), '1')
    expect(html).toMatch(/data-part="notice-word"[^>]*>一言 1</)
    expect(html).toContain('直します')
  })
})
