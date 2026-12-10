import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Place } from '../api/places.ts'
import { toPoint } from './review-lines.ts'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「線と画面の位置」: 線と印は、面を送ると、その版の画面の中身と一緒に動く。どの端末で開いても、中身の同じ所に重なる。
// 線の点は、中身の高さいっぱいの層（HTML の版）か、画面そのもの（画像の版）の中の割合で持つ。

describe('線の点は、中身の中の割合（端末と、送った位置によらない）', () => {
  // スマホの幅（375 px）で作った、高さ 2400 px の HTML の、中身の (187.5, 1300) の所
  const content = { x: 187.5, y: 1300, width: 375, height: 2400 }
  /** 縮める割合 scale で出し、中身を scroll だけ送った時の、層の位置と、その所の画面の上の位置 */
  function onDevice(left: number, top: number, scale: number, scroll: number) {
    const layer = { left, top: top - scroll * scale, width: content.width * scale, height: content.height * scale }
    return toPoint(layer.left + content.x * scale, layer.top + content.y * scale, layer)
  }

  it('スマホ（縮めて出す）と PC（そのまま出す）で、中身の同じ所は、同じ点になる', () => {
    const phone = onDevice(16, 330, 343 / 375, 0)
    const pc = onDevice(446, 160, 1, 0)
    expect(phone).toEqual(pc)
    expect(phone).toEqual([50, 54.17])
  })

  it('中身を送っていても、中身の同じ所は、同じ点になる（送った位置のまま描ける）', () => {
    expect(onDevice(16, 330, 343 / 375, 1200)).toEqual(onDevice(16, 330, 343 / 375, 0))
  })

  it('2本の指で広げた時（面ごと大きく出る時）も、中身の同じ所は、同じ点になる', () => {
    expect(onDevice(32, 660, (343 / 375) * 2, 0)).toEqual(onDevice(16, 330, 343 / 375, 0))
  })
})

describe('HTML の版の線と印は、中身と一緒に動く層に置く', () => {
  const place: Place = {
    id: 'abc123',
    createdAt: '2026-12-10T00:00:00.000Z',
    createdBy: '作る人',
    versions: [
      { number: 1, kind: 'html', htmlWidth: 'phone', fileName: '画面.html', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '2026-12-10T00:00:00.000Z', createdBy: '作る人' },
    ],
    notices: [
      {
        number: 1,
        versionNumber: 1,
        lines: [{ color: '#e53935', width: 2, points: [[40, 80], [60, 82]] }],
        word: '',
        createdAt: '2026-12-10T00:00:00.000Z',
        createdBy: '作る人',
      },
    ],
  }
  const shown = renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )

  it('置いた気づきの線と印が、層の中にある', () => {
    const layer = shown.slice(shown.indexOf('data-part="html-layer"'))
    expect(shown).toContain('data-part="html-layer"')
    expect(layer).toContain('data-part="lines"')
    expect(layer).toContain('<polyline')
    expect(layer).toContain('data-part="mark"')
  })

  it('印は、層の中の割合の所に出る', () => {
    const mark = /<a\b[^>]*data-part="mark"[^>]*>/.exec(shown)?.[0] ?? ''
    expect(mark).toMatch(/left:\d+(\.\d+)?%/)
    expect(mark).toMatch(/top:\d+(\.\d+)?%/)
  })
})
