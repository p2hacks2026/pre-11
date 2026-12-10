import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Place } from '../api/places.ts'
import App from '../App.tsx'
import { DetailView } from './DetailPage.tsx'

const render = (path: string) =>
  renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )
const whole = render('/review/abc123/detail/3')
// 気づきの詳細は、レビューの場の上に重ねて出る。数えるのは、重ねた物の中だけ
const html = whole.slice(whole.indexOf('data-part="detail-backdrop"'))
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

// 場を読んだ結果ごとに、何が出るか（決まり「気づきの置き方」）
describe('気づきの詳細に出る物（場を読んだ結果ごと）', () => {
  const place: Place = {
    id: 'abc123',
    createdAt: '2026-12-09T00:00:00.000Z',
    createdBy: '作る人',
    versions: [
      { number: 1, kind: 'image', fileName: '画面 1.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '2026-12-09T00:00:00.000Z', createdBy: '作る人' },
    ],
    notices: [
      { number: 1, versionNumber: 1, lines: [{ color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }], word: '端が切れている', createdAt: '', createdBy: '見る人', lit: false, bangs: 1, answers: [] },
      { number: 2, versionNumber: 1, lines: [{ color: '#1e88e5', width: 5, points: [[50, 60], [70, 80]] }], word: '', createdAt: '', createdBy: '見る人', lit: false, bangs: 3, answers: [] },
    ],
  }
  const view = (props: { noticeId: string; place: Place | null; loading: boolean }) =>
    renderToString(
      <StaticRouter location={`/review/abc123/detail/${props.noticeId}`}>
        <DetailView placeId="abc123" {...props} />
      </StaticRouter>,
    )
  const countIn = (text: string, part: string) => text.split(`data-part="${part}"`).length - 1

  it('置いた気づきの、版の画面（1つ）と、その上の線、番号、一言が出る', () => {
    const shown = view({ noticeId: '1', place, loading: false })
    expect(countIn(shown, 'version')).toBe(1)
    expect(shown).toContain('版 1')
    expect(shown).toContain('src="/api/places/abc123/versions/1/file"')
    expect(countIn(shown, 'line')).toBe(1)
    expect(shown).toContain('points="10,20 30,40"')
    expect(shown).toContain('気づき 1')
    expect(shown).toMatch(/data-part="notice-word"[^>]*>端が切れている</)
    expect(shown).not.toContain('<ellipse')
    expect(shown).not.toContain('（気づきの一言）')
  })

  it('「!」の数は、その気づきの「!」の数（決まり「「!」を足す」。置いたばかりは 1）', () => {
    expect(view({ noticeId: '1', place, loading: false })).toMatch(/data-part="bang-count"[^>]*>1</)
    expect(view({ noticeId: '2', place, loading: false })).toMatch(/data-part="bang-count"[^>]*>3</)
  })

  it('一言が無い気づきは、一言の所が空', () => {
    const shown = view({ noticeId: '2', place, loading: false })
    expect(shown).toMatch(/data-part="notice-word"[^>]*><\/p>/)
    expect(shown).toContain('points="50,60 70,80"')
  })

  it('#19 でやらない所（置いた人、「!」の数、明かり、答え）は、見本のまま出る', () => {
    const shown = view({ noticeId: '1', place, loading: false })
    for (const part of ['notice-author', 'bang-count', 'add-bang', 'answers', 'draw-answer', 'place-answer']) {
      expect(countIn(shown, part), part).toBe(1)
    }
    expect(countIn(shown, 'light-on') + countIn(shown, 'light-off')).toBe(1)
  })

  it('無い気づきと、読んでいる間は、版も一言も出さない', () => {
    for (const shown of [view({ noticeId: '9', place, loading: false }), view({ noticeId: '1', place: null, loading: true })]) {
      expect(countIn(shown, 'version')).toBe(0)
      expect(shown).toMatch(/data-part="notice-word"[^>]*><\/p>/)
    }
  })
})

// 明かりの見た目で、点けるボタンか消すボタンの、どちらか1つが出る（決まり「明かり」）
describe('気づきの詳細の明かり', () => {
  const placeWith = (lit: boolean): Place => ({
    id: 'abc123',
    createdAt: '',
    createdBy: '作る人',
    versions: [{ number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作る人' }],
    notices: [{ number: 1, versionNumber: 1, lines: [{ color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }], word: '', createdAt: '', createdBy: '見る人', lit, bangs: 1, answers: [] }],
  })
  const view = (place: Place) =>
    renderToString(
      <StaticRouter location="/review/abc123/detail/1">
        <DetailView placeId="abc123" noticeId="1" place={place} loading={false} />
      </StaticRouter>,
    )

  it('明かりが消えている気づきは「明かりを点ける」だけが出る', () => {
    const shown = view(placeWith(false))
    expect(shown).toContain('明かりを点ける')
    expect(shown).not.toContain('明かりを消す')
  })

  it('明かりが点いている気づきは「明かりを消す」だけが出る', () => {
    const shown = view(placeWith(true))
    expect(shown).toContain('明かりを消す')
    expect(shown).not.toContain('明かりを点ける')
  })

  it('開いたばかりの時は、案内役は出ていない（点けた時だけ出る。決まり「案内役」）', () => {
    expect(view(placeWith(false))).not.toContain('data-part="light-guide"')
    expect(view(placeWith(true))).not.toContain('data-part="light-guide"')
  })
})
