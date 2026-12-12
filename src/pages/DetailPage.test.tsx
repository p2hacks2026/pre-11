import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place, Version } from '../api/places.ts'
import App from '../App.tsx'
import { DetailView } from './DetailPage.tsx'
import { detailMessages, solvedViews } from './detail-solved.ts'

// 決まり「解決した気づきを見る」（画面「気づきの詳細」）

const version = (number: number): Version => ({ number, kind: 'image', fileName: 'a.png', fileUrl: `/api/places/abc123/versions/${number}/file`, createdAt: '', createdBy: '作る人' })
const stay = { sx: 1, sy: 1, tx: 0, ty: 0 }
const solved: Notice = {
  number: 3,
  versionNumber: 1,
  lines: [{ color: '#e53935', width: 2, points: [[40, 30], [40, 30]] }],
  word: 'ボタンが小さい',
  createdAt: '',
  createdBy: '置いた人の名前',
  // 版 2 まで付いてきて、版 3 で解決した
  appearances: [
    { versionNumber: 1, move: stay },
    { versionNumber: 2, move: { sx: 1, sy: 1, tx: 10, ty: 5 } },
  ],
  fixed: true,
  solvedVersion: 3,
  lit: true,
  solvedBy: '解決した人の名前',
  bangs: 4,
  sketch: [{ color: '#000000', width: 2, points: [[1, 2], [3, 4]] }],
  answers: [
    { number: 1, versionNumber: 1, lines: [], word: '一つ目の返信', createdAt: '', createdBy: '返信した人1' },
    { number: 2, versionNumber: 2, lines: [], word: '二つ目の返信', createdAt: '', createdBy: '返信した人2' },
  ],
}
const place: Place = { id: 'abc123', createdAt: '', createdBy: '作る人', versions: [1, 2, 3, 4].map(version), notices: [solved] }

const detail = (target: Place | null, noticeId = '3', loading = false) =>
  renderToString(
    <StaticRouter location={`/review/abc123/detail/${noticeId}`}>
      <DetailView placeId="abc123" noticeId={noticeId} place={target} loading={loading} />
    </StaticRouter>,
  )
const textOf = (html: string, part: string) => new RegExp(`data-part="${part}"[^>]*>([^<]*)<`).exec(html)?.[1]

describe('前の画面と後の画面', () => {
  it('前は、その気づきが最後に出ていた版（電球は、その版の上の所）。後は、解決した時にできた版', () => {
    const views = solvedViews(solved, place)
    expect(views.before?.version.number).toBe(2)
    expect(views.before?.point).toEqual([50, 35])
    expect(views.after?.number).toBe(3)
  })

  it('7版より前の「直す!」の気づき（解決した版が分からない）は、最後に出ていた版の次の版を後にする', () => {
    expect(solvedViews({ ...solved, solvedVersion: null }, place).after?.number).toBe(3)
    const last = solvedViews({ ...solved, solvedVersion: null }, { ...place, versions: [1, 2].map(version) })
    expect(last.before?.version.number).toBe(2)
    expect(last.after).toBeNull()
  })
})

describe('画面「気づきの詳細」', () => {
  const html = detail(place)

  it('番号、一言、置いた人、解決した人、「たしかに」の数、ミニメモの絵、全部の返信が出る', () => {
    expect(textOf(html, 'notice-number')).toBe('気づき 3')
    expect(textOf(html, 'notice-word')).toBe('ボタンが小さい')
    expect(textOf(html, 'notice-author')).toBe('置いた人の名前')
    expect(textOf(html, 'notice-solver')).toBe('解決した人の名前')
    // /api/ の数は 4（置いた時を 1 と数える）。画面に出す数は、置いた人の分を引いた 3
    expect(textOf(html, 'bang-count')).toBe('3')
    expect(html).toContain('data-part="memo-picture"')
    // ここでは、何も足せない（ミニメモは、絵だけで、色や「のせる」は出ない）
    expect(html).not.toContain('data-part="memo-tools"')
    expect(html.indexOf('一つ目の返信')).toBeGreaterThan(0)
    expect(html.indexOf('二つ目の返信')).toBeGreaterThan(html.indexOf('一つ目の返信'))
    expect(html).toContain('返信した人2')
  })

  it('前の画面（電球つき）と後の画面が並ぶ', () => {
    expect(html).toContain('src="/api/places/abc123/versions/2/file"')
    expect(html).toContain('src="/api/places/abc123/versions/3/file"')
    expect(html.split('data-part="detail-bulb"')).toHaveLength(2)
    // 解決した気づきの電球は、灯った絵（決まり「電球の絵」）
    expect(html).toMatch(/data-part="detail-bulb"[^>]*><span[^>]*><img[^>]*src="[^"]*mark-on-128/)
    expect(html).toContain('left:50%;top:35%')
  })

  it('何も足せない。押せる物は「閉じる」だけで、「閉じる」はレビューの場へ', () => {
    expect(html.match(/<(button|input|textarea|select)\b/g)).toBeNull()
    expect(html.match(/<a\b/g)).toHaveLength(1)
    expect(html).toMatch(/<a[^>]*href="\/review\/abc123"[^>]*>閉じる<\/a>/)
  })

  it('解決していない気づきと、無い気づきは、中身を出さない', () => {
    const open = detail({ ...place, notices: [{ ...solved, fixed: false }] })
    expect(textOf(open, 'detail-message')).toBe(detailMessages.open)
    expect(open).not.toContain('ボタンが小さい')
    expect(textOf(detail(place, '9'), 'detail-message')).toBe(detailMessages.notFound)
  })

  it('読んでいる間は、番号と「閉じる」だけ', () => {
    const loading = detail(null, '3', true)
    expect(loading).toContain('閉じる')
    expect(loading).not.toContain('data-part="detail-message"')
    expect(loading).not.toContain('data-part="notice-word"')
  })

  it('行き先を直に開くと、レビューの場の上に重ねて出る', () => {
    const whole = renderToString(
      <StaticRouter location="/review/abc123/detail/3">
        <App />
      </StaticRouter>,
    )
    expect(whole).toContain('data-screen="review"')
    expect(whole).toContain('data-part="detail-backdrop"')
  })
})
