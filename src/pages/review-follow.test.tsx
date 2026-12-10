import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place } from '../api/places.ts'
import { DetailView } from './DetailPage.tsx'
import { ReviewView } from './ReviewPage.tsx'
import { leftBehindCount, leftBehindMessage, noticesByVersion } from './review-follow.ts'

// 決まり「気づきが付いてくる」の、画面の側。付いてきた先は Worker が決めて返す（appearances）

const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] as [number, number][] }
const notice = (number: number, extra: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines: [line],
  word: '',
  createdAt: '',
  createdBy: '見る人',
  lit: false,
  bangs: 1,
  answers: [],
  ...extra,
})
const stay = { sx: 1, sy: 1, tx: 0, ty: 0 }
const down = { sx: 1, sy: 0.5, tx: 0, ty: 30 }
// 気づき 1 は、版 1 に置いて、版 2 に付いてきた（下へ動いた）。気づき 2 は、版 1 に置いて、付いてこなかった。気づき 3 は、「直す!」が付いて残った
const followed = notice(1, { appearances: [{ versionNumber: 1, move: stay }, { versionNumber: 2, move: down }] })
const left = notice(2, { appearances: [{ versionNumber: 1, move: stay }] })
const litLeft = notice(3, { fixed: true, appearances: [{ versionNumber: 1, move: stay }] })

describe('気づきを、出ている版ごとに分ける', () => {
  it('付いてきた版の上の線は、置いた版の線を、その版の動かし方で動かした所', () => {
    const grouped = noticesByVersion([followed, left])
    expect(grouped.get(1)?.map((one) => one.notice.number)).toEqual([1, 2])
    const onSecond = grouped.get(2) ?? []
    expect(onSecond.map((one) => one.notice.number)).toEqual([1])
    expect(onSecond[0].lines[0].points).toEqual([
      [10, 40],
      [30, 50],
    ])
  })

  it('出ている版が無い気づき（見本など）は、置いた版にだけ出る', () => {
    expect([...noticesByVersion([notice(5, { versionNumber: 3 })]).keys()]).toEqual([3])
  })

  it('付いてこなかった気づきは、いちばん新しい版に出ていない、「直す!」が付いていない物（AT-8）', () => {
    expect(leftBehindCount([followed, left, litLeft], 2)).toBe(1)
    expect(leftBehindCount([followed, left, litLeft], 1)).toBe(0)
    expect(leftBehindMessage(1)).toBe('付いてこなかった気づきが 1 個あります')
    expect(leftBehindMessage(0)).toBe('')
  })
})

const place: Place = {
  id: 'abc123',
  createdAt: '',
  createdBy: '作る人',
  versions: [
    { number: 1, kind: 'image', fileName: '画面 1.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作る人' },
    { number: 2, kind: 'html', htmlWidth: 'phone', fileName: '画面 2.html', fileUrl: '/api/places/abc123/versions/2/file', createdAt: '', createdBy: '作る人' },
  ],
  notices: [followed, left, litLeft],
}

describe('レビューの場に出る、付いてきた気づき', () => {
  const shown = renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )
  const cards = shown.split('data-part="version"').slice(1)

  it('付いてきた気づきは、どちらの版にも出る。数は、1つと数える（AT-6）', () => {
    expect(cards.map((card) => /<span>(気づき \d+)<\/span>/.exec(card)?.[1])).toEqual(['気づき 3', '気づき 1'])
    expect(/data-part="notice-count"[^>]*>(\d+)</.exec(shown)?.[1]).toBe('3')
  })

  it('付いてきた版の上では、印は、動かした線のそばに出る', () => {
    const marks = (card: string) => [...card.matchAll(/data-part="mark"[^>]*style="left:([\d.]+)%;top:([\d.]+)%"|style="left:([\d.]+)%;top:([\d.]+)%"[^>]*data-part="mark"/g)].length
    expect(marks(cards[0])).toBe(3)
    expect(marks(cards[1])).toBe(1)
    expect(cards[1]).toContain('points="10,40 30,50"')
  })

  it('明かりが点いた、付いてきた気づきは、明かりが点いた数でも、1つと数える（AT-7）', () => {
    const litFollowed = renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={{ ...place, notices: [{ ...followed, lit: true }] }} loading={false} />
      </StaticRouter>,
    )
    expect(/data-part="lit-count"[^>]*>(\d+)</.exec(litFollowed)?.[1]).toBe('1')
    // どちらの版の上でも、印は明かりが点いている
    const litCards = litFollowed.split('data-part="version"').slice(1)
    expect(litCards.map((card) => /data-part="mark"[\s\S]*?<img src="([^"]*)"/.exec(card)?.[1])).toEqual(['/design/mark-on.png', '/design/mark-on.png'])
  })

  it('付いてこなかった気づきの数が出る（「直す!」が付いた物は数えない）', () => {
    expect(/data-part="left-behind-count"[^>]*>(\d+)</.exec(shown)?.[1]).toBe('1')
  })
})

describe('気づきの詳細に並ぶ、2つの版の画面（AT-5、AT-9、AT-11）', () => {
  const withAnswer: Notice = {
    ...followed,
    answers: [{ number: 1, versionNumber: 2, lines: [{ color: '#1e88e5', width: 2, points: [[50, 50], [60, 60]] }], word: '', createdAt: '', createdBy: '答える人' }],
  }
  const view = (target: Notice) =>
    renderToString(
      <StaticRouter location={`/review/abc123/detail/${target.number}`}>
        <DetailView placeId="abc123" noticeId={String(target.number)} place={{ ...place, notices: [target] }} loading={false} />
      </StaticRouter>,
    )
  const versionsOf = (shown: string) => shown.split('data-part="version"').slice(1)

  it('置いた時の版と、いちばん新しい版の画面が並び、どちらにも、その版の上の所に線が出る', () => {
    const [first, second] = versionsOf(view(withAnswer))
    expect(first).toContain('版 1')
    expect(first).toContain('points="10,20 30,40"')
    expect(second).toContain('版 2')
    expect(second).toContain('points="10,40 30,50"')
  })

  it('HTML の版は、画像ではなく、HTML の枠で出る', () => {
    const [first, second] = versionsOf(view(withAnswer))
    expect(first).toContain('data-part="version-image"')
    expect(second).not.toContain('data-part="version-image"')
    expect(second).toContain('data-part="html-layer"')
  })

  it('いちばん新しい版の画面の上に、答えの線も出る（描いた版の上の所に）', () => {
    const [first, second] = versionsOf(view(withAnswer))
    expect(first).not.toContain('data-part="placed-answer-lines"')
    expect(second).toContain('data-part="placed-answer-lines"')
    expect(second).toContain('points="50,50 60,60"')
  })

  it('1つの版にしか出ていない気づきは、画面1つ', () => {
    expect(versionsOf(view(left))).toHaveLength(1)
  })
})
