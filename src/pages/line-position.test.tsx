import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Place } from '../api/places.ts'
import { layerShift } from './html-frame.ts'
import { toPoint } from './review-lines.ts'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「線と画面の位置」: 線と印は、面を送ると、その版の画面の中身と一緒に動く。どの端末で開いても、中身の同じ所に重なる。
// 線の点は、中身の高さいっぱいの層（HTML の版）か、画面そのもの（画像の版）の中の割合で持つ。
// 層の位置は、画面の上で実際に動かした量（layerShift）から決め、指の位置は、枠の中の中身がどこに見えるかから、別に決める。

describe('線の点は、中身の中の割合（端末と、送った位置によらない）', () => {
  // スマホの幅（375 px）で作った、高さ 2400 px の HTML の、中身の (187.5, 1300) の所
  const doc = { width: 375, height: 2400 }
  const target = { x: 187.5, y: 1300 }

  /**
   * 枠を (left, top) に、scale で縮めて出し、中身を scroll だけ送った時に、中身の target の所を押すと、どの点になるか。
   * 指の位置: 枠の中では、中身は scroll だけ上へ送られ、scale で縮んで見える（ブラウザがそう出す）
   * 層の位置: 線と印の層は、layerShift だけ動かす（VersionHtml がそう出す）
   */
  function pressAt(left: number, top: number, scale: number, scroll: number) {
    const finger = { x: left + target.x * scale, y: top + (target.y - scroll) * scale }
    const layer = { left, top: top + layerShift(scroll, scale), width: doc.width * scale, height: doc.height * scale }
    return toPoint(finger.x, finger.y, layer)
  }

  it('スマホ（縮めて出す）と PC（そのまま出す）で、中身の同じ所は、同じ点になる', () => {
    expect(pressAt(16, 330, 343 / 375, 0)).toEqual([50, 54.17])
    expect(pressAt(446, 160, 1, 0)).toEqual([50, 54.17])
  })

  it('中身を送っていても、中身の同じ所は、同じ点になる（送った位置のまま描ける）', () => {
    expect(pressAt(16, 330, 343 / 375, 1200)).toEqual([50, 54.17])
    expect(pressAt(446, 160, 1, 700)).toEqual([50, 54.17])
  })

  it('2本の指で広げた時（面ごと大きく出る時）も、中身の同じ所は、同じ点になる', () => {
    expect(pressAt(32, 660, (343 / 375) * 2, 600)).toEqual([50, 54.17])
  })

  it('層は、中身を送った向きに、送った分だけ動く', () => {
    expect(layerShift(0, 0.5)).toBe(-0)
    expect(layerShift(1200, 0.5)).toBe(-600)
  })
})

/** renderToString の結果から、data-part の div の、中身だけを取り出す（入れ子の div も数える） */
function insideDiv(html: string, part: string): string {
  const open = html.indexOf(`data-part="${part}"`)
  if (open < 0) return ''
  const start = html.indexOf('>', open) + 1
  const tag = /<div\b|<\/div>/g
  tag.lastIndex = start
  let depth = 1
  for (let found = tag.exec(html); found; found = tag.exec(html)) {
    depth += found[0] === '</div>' ? -1 : 1
    if (depth === 0) return html.slice(start, found.index)
  }
  return ''
}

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
        lit: false,
        bangs: 1,
        answers: [],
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
  const layer = insideDiv(shown, 'html-layer')

  it('置いた気づきの線と印が、層の中にある。層の外には無い', () => {
    expect(layer).toContain('data-part="lines"')
    expect(layer).toContain('<polyline')
    expect(layer).toContain('data-part="mark"')
    const outside = shown.replace(layer, '')
    expect(outside).not.toContain('<polyline')
    expect(outside).not.toContain('data-part="mark"')
  })

  it('印は、線のいちばん上の点（層の中の 40%、80%）に出る', () => {
    const mark = /<a\b[^>]*data-part="mark"[^>]*>/.exec(layer)?.[0] ?? ''
    expect(mark).toContain('left:40%')
    expect(mark).toContain('top:80%')
  })

  it('取り出し方の確かめ: 層のすぐ後ろに置いた物は、層の中に入らない', () => {
    const html = '<div data-part="html-layer"><div>中</div><svg></svg></div><a data-part="mark"></a>'
    expect(insideDiv(html, 'html-layer')).toBe('<div>中</div><svg></svg>')
  })
})
