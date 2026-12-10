import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { stay } from '../../shared/follow.ts'
import type { Notice, Place, Version } from '../api/places.ts'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「気づきのカード」。レビューの場の、版の画面の横に出るカード
const lineAt = (x: number, y = 20) => [{ color: '#e53935', width: 2, points: [[x, y], [x + 4, y + 5]] as [number, number][] }]
const notice = (number: number, x: number, more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines: lineAt(x),
  word: '',
  createdAt: '',
  createdBy: '見る人',
  lit: false,
  fixed: false,
  bangs: 1,
  answers: [],
  ...more,
})
const version = (number: number): Version => ({ number, kind: 'image', fileName: 'a.png', fileUrl: `/api/places/abc123/versions/${number}/file`, createdAt: '', createdBy: '作る人' })
const placeWith = (notices: Notice[], versions = [version(1)]): Place => ({ id: 'abc123', createdAt: '', createdBy: '作る人', versions, notices })
const review = (place: Place | null) =>
  renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )
const versionsOf = (html: string) => html.split('data-part="version"').slice(1)
const cardsOf = (html: string) => html.match(/<li[^>]*data-part="card"[\s\S]*?<\/li>/g) ?? []
const sideOf = (card: string) => /data-side="(left|right)"/.exec(card)?.[1]
const numberOf = (card: string) => /data-notice="(\d+)"/.exec(card)?.[1]

describe('気づきのカード', () => {
  it('置いた気づきは、番号・一言・置いた人の名前・電球・「!」の数・「!」を足すボタンが入ったカードで出る（AT-1）', () => {
    const [card] = cardsOf(review(placeWith([notice(1, 10, { word: '端が切れている', createdBy: '置く人' })])))
    expect(card).toMatch(/data-part="card-number"[^>]*>1</)
    expect(card).toMatch(/data-part="card-word"[^>]*>端が切れている</)
    expect(card).toMatch(/data-part="card-author"[^>]*>置く人</)
    expect(card).toContain('data-part="card-bulb"')
    expect(card).toContain('「!」の数 1')
    expect(card).toContain('data-part="card-add-bang"')
    expect(card).not.toContain('data-part="card-fix"')
  })

  it('ミニスペースの絵がある気づきは、カードに絵が出る。無い気づきは、出ない（決まり「ミニスペース」）', () => {
    const sketch = [{ color: '#1e88e5', width: 4, points: [[0, 0], [50, 75]] as [number, number][] }]
    const [withSketch, without] = cardsOf(review(placeWith([notice(1, 10, { sketch }), notice(2, 12)])))
    expect(withSketch).toMatch(/<svg[^>]*data-part="sketch"/)
    expect(withSketch).toContain('points="0,0 50,75"')
    expect(without).not.toContain('data-part="sketch"')
  })

  it('置いた絵を、足したり変えたりする所は無い（カードの絵は、なぞっても何も起きない形）（AT-7）', () => {
    const sketch = [{ color: '#1e88e5', width: 4, points: [[0, 0], [50, 75]] as [number, number][] }]
    const html = review(placeWith([notice(1, 10, { sketch })]))
    // なぞって描けるのは、置く前のミニスペース（sketch-area）だけ。線を描く前は、出ていない
    expect(html).not.toContain('data-part="sketch-area"')
  })

  it('一言が無い気づきは、一言の欄を出さない', () => {
    const [card] = cardsOf(review(placeWith([notice(1, 10)])))
    expect(card).not.toContain('data-part="card-word"')
  })

  it('電球を押すと、気づきの詳細へ（重ねて出る行き先）', () => {
    const [card] = cardsOf(review(placeWith([notice(3, 10)])))
    const bulb = (card ?? '').match(/<a[^>]*data-part="card-bulb"[^>]*>/)?.[0] ?? ''
    expect(bulb).toContain('href="/review/abc123/detail/3"')
  })

  it('右の端に近い気づきは右、真ん中と左の端に近い気づきは左に出る（AT-2）', () => {
    const cards = cardsOf(review(placeWith([notice(1, 90), notice(2, 48), notice(3, 5)])))
    expect(Object.fromEntries(cards.map((card) => [numberOf(card), sideOf(card)]))).toEqual({ '1': 'right', '2': 'left', '3': 'left' })
  })

  it('左のカードは画面の前に、右のカードは画面の後に並ぶ', () => {
    const [onVersion] = versionsOf(review(placeWith([notice(1, 90), notice(2, 5)])))
    const left = onVersion.indexOf('data-side="left"')
    const screen = onVersion.indexOf('data-part="version-screen"')
    const right = onVersion.indexOf('data-side="right"')
    expect(left).toBeLessThan(screen)
    expect(screen).toBeLessThan(right)
  })

  it('明かりが点いた気づきは、電球が点いた見た目。「直す!」が付いた気づきは、札が出る', () => {
    const [card] = cardsOf(review(placeWith([notice(1, 10, { lit: true, bangs: 2, fixed: true })])))
    expect(card).toContain('data-lit="true"')
    expect(card).toContain('mark-on.png')
    expect(card).toContain('「!」の数 2')
    expect(card).toContain('data-part="card-fix"')
  })

  it('付いてきた気づきのカードは、新しい版の横に出て、前の版の横には出ない（AT-5）。「直す!」で残った気づきは、前の版の横（AT-6）', () => {
    const followed = notice(1, 10, { appearances: [{ versionNumber: 1, move: stay }, { versionNumber: 2, move: stay }] })
    const fixed = notice(2, 10, { fixed: true, appearances: [{ versionNumber: 1, move: stay }] })
    const [first, second] = versionsOf(review(placeWith([followed, fixed], [version(1), version(2)])))
    expect(cardsOf(first).map(numberOf)).toEqual(['2'])
    expect(cardsOf(second).map(numberOf)).toEqual(['1'])
  })

  it('場が無い時は、置き場所が見えるように、見本のミニスペース（一言の欄つき）が左に出る', () => {
    const html = review(null)
    const left = html.slice(html.indexOf('data-part="side" data-side="left"'), html.indexOf('data-part="version-screen"'))
    expect(left).toContain('data-part="mini-space"')
    expect(left).toContain('name="word"')
  })

  it('場が無い時は、置き場所が見えるように、見本のカードが左右に1つずつ出る。見本の「!」を足すボタンは押せない', () => {
    const cards = cardsOf(review(null))
    expect(cards.map(sideOf)).toEqual(['left', 'right'])
    for (const card of cards) expect(card).toMatch(/<button[^>]*disabled=""[^>]*data-part="card-add-bang"|<button[^>]*data-part="card-add-bang"[^>]*disabled=""/)
  })

  it('本物の気づきのカードの「!」を足すボタンは、押せる', () => {
    const [card] = cardsOf(review(placeWith([notice(1, 10)])))
    expect((card ?? '').match(/<button[^>]*data-part="card-add-bang"[^>]*>/)?.[0]).not.toContain('disabled')
  })
})
