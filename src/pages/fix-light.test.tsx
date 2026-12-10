import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place } from '../api/places.ts'
import App from '../App.tsx'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「明かり」「「直す!」」「数」（6版）。明かりは「!」の数で点き、「直す!」は別の印
const lineAt = (x: number) => [{ color: '#e53935', width: 2, points: [[x, 20], [x + 5, 40]] as [number, number][] }]
const notice = (number: number, more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines: lineAt(number * 20),
  word: '',
  createdAt: '',
  createdBy: '見る人',
  lit: false,
  fixed: false,
  bangs: 1,
  answers: [],
  ...more,
})
const placeWith = (notices: Notice[]): Place => ({
  id: 'abc123',
  createdAt: '',
  createdBy: '作る人',
  versions: [{ number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作る人' }],
  notices,
})
const review = (place: Place) =>
  renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )
const countOf = (html: string, part: string) => new RegExp(`data-part="${part}"[^>]*>(\\d+)<`).exec(html)?.[1]
const marksOf = (html: string) => html.match(/<a\b[^>]*data-part="mark"[^>]*>.*?<\/a>/g) ?? []

describe('レビューの場の、明かりと「直す!」', () => {
  it('置いたばかりの気づきの印は、明かりが消えた見た目で、「!」の数は 1（AT-2）', () => {
    const [mark] = marksOf(review(placeWith([notice(1)])))
    expect(mark).toContain('data-lit="false"')
    expect(mark).toContain('mark-off.png')
    expect(mark).toContain('「!」の数 1）')
  })

  it('気づきを2つ置いて、1つに「直す!」を付けると、気づきの数 2、「直す!」が付いた数 1。版の見出しにも同じ数（AT-4）', () => {
    const html = review(placeWith([notice(1), notice(2, { fixed: true })]))
    expect(countOf(html, 'notice-count')).toBe('2')
    expect(countOf(html, 'fixed-count')).toBe('1')
    expect(countOf(html, 'lit-count')).toBe('0')
    const heading = /data-part="version-heading"[^>]*>(.*?)<\/h2>/.exec(html)?.[1] ?? ''
    expect(heading).toContain('気づき 2')
    expect(heading).toContain('明かり 0')
    expect(heading).toContain('直す! 1')
  })

  it('「直す!」が付いた気づきの印のそばに、「直す!」の札が出る。付いていない印には出ない', () => {
    const [plain, fixed] = marksOf(review(placeWith([notice(1), notice(2, { fixed: true })])))
    expect(plain).not.toContain('data-part="mark-fix"')
    expect(fixed).toContain('data-part="mark-fix"')
    expect(fixed).toContain('data-fixed="true"')
  })

  it('明かりと「直す!」は別の物。明かりが点いた数と「直す!」が付いた数は、別に数える', () => {
    const html = review(placeWith([notice(1, { lit: true, bangs: 2 }), notice(2, { fixed: true }), notice(3, { lit: true, bangs: 3, fixed: true })]))
    expect(countOf(html, 'notice-count')).toBe('3')
    expect(countOf(html, 'lit-count')).toBe('2')
    expect(countOf(html, 'fixed-count')).toBe('2')
  })

  it('「直す!」を持たない気づき（前の Worker の返事）は、付いていない物として出る', () => {
    const old = notice(1)
    delete old.fixed
    const html = review(placeWith([old]))
    expect(countOf(html, 'fixed-count')).toBe('0')
    expect(marksOf(html)[0]).not.toContain('data-part="mark-fix"')
  })
})

describe('明かりを手で点ける・消すボタンは、どの画面にも無い（AT-3）', () => {
  const paths = ['/', '/new', '/github', '/help', '/review/abc123', '/review/abc123/detail/1', '/review/abc123/history']
  it.each(paths)('%s', (path) => {
    const html = renderToString(
      <StaticRouter location={path}>
        <App />
      </StaticRouter>,
    )
    expect(html).not.toContain('明かりを点ける')
    expect(html).not.toContain('明かりを消す')
    expect(html).not.toMatch(/data-part="light-(on|off)"/)
  })
})
