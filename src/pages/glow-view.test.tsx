import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place } from '../api/places.ts'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「光る線」。線の位置は、ブラウザで測ってから決める（review-glow.ts）。ここでは、線の層と、測るための印があるかを見る
const notice: Notice = {
  number: 4,
  versionNumber: 1,
  lines: [{ color: '#e53935', width: 2, points: [[10, 20], [14, 25]] }],
  word: '',
  createdAt: '',
  createdBy: '見る人',
  lit: true,
  fixed: false,
  bangs: 2,
  answers: [],
}
const place: Place = {
  id: 'abc123',
  createdAt: '',
  createdBy: '作る人',
  versions: [{ number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作る人' }],
  notices: [notice],
}
const html = renderToString(
  <StaticRouter location="/review/abc123">
    <ReviewView placeId="abc123" place={place} loading={false} />
  </StaticRouter>,
)

describe('光る線の層', () => {
  it('版が並ぶ面の中に、線の層がある（指やマウスは通す。読み上げには出さない）', () => {
    const board = html.slice(html.indexOf('data-part="board"'))
    expect(board).toMatch(/<svg[^>]*data-part="glow-lines"[^>]*aria-hidden="true"/)
  })

  it('印には、どの気づきの物かが付いている（同じ番号のカードとつなぐため）', () => {
    expect(html).toMatch(/<a[^>]*data-part="mark"[^>]*data-notice="4"[^>]*data-lit="true"/)
    expect(html).toMatch(/<li[^>]*data-part="card"[^>]*data-notice="4"/)
  })
})
