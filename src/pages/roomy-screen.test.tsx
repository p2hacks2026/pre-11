import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place, Version } from '../api/places.ts'
import { keptScroll, screenStyleOf } from './roomy-screen.ts'
import { ReviewView } from './ReviewPage.tsx'

// 画面の枠の大きさと、カードを開く・しまう（決まり「レビューの場の並び」「気づきのカード」）。

describe('画面の元の幅と割合（screenStyleOf）', () => {
  const image = { src: '/a', width: 1200, height: 600 }

  it('HTML の版は、選んだ幅の大きさ', () => {
    expect(screenStyleOf('pc', null, '/a')).toEqual({ '--screen-width': '1280px', '--screen-ratio': 1.6 })
    expect(screenStyleOf('phone', null, '/a')).toEqual({ '--screen-width': '375px', '--screen-ratio': 375 / 812 })
  })

  it('画像の版は、今出ている画像の幅だけ（見える高さでは、小さくしない）', () => {
    expect(screenStyleOf(undefined, image, '/a')).toEqual({ '--screen-width': '1200px' })
  })

  it('前の画像の大きさは、使わない', () => {
    expect(screenStyleOf(undefined, image, '/b')).toBeUndefined()
    expect(screenStyleOf(undefined, null, '/a')).toBeUndefined()
  })

  it('幅か高さが 0 の時は、何も付けない', () => {
    expect(screenStyleOf(undefined, { src: '/a', width: 0, height: 600 }, '/a')).toBeUndefined()
    expect(screenStyleOf(undefined, { src: '/a', width: 1200, height: 0 }, '/a')).toBeUndefined()
    expect(screenStyleOf(undefined, { src: '/a', width: 0, height: 0 }, '/a')).toBeUndefined()
  })
})

describe('画像の大きさが変わった時の、枠の中の送り位置（keptScroll）', () => {
  it('残す点は、枠の中の同じ高さに残る（縮む時も、広がる時も）', () => {
    // 高さ 2000 の画像の 1200 の点が、枠の上から 400 に見えている
    expect(keptScroll(800, 600, 2000, 1000, 0.6)).toBe(200)
    expect(keptScroll(200, 600, 1000, 2000, 0.6)).toBe(800)
  })

  it('残す点が無いか、見えていない時は、真ん中に見ていた所を残す', () => {
    expect(keptScroll(700, 600, 2000, 1000, null)).toBe(200)
    expect(keptScroll(700, 600, 2000, 1000, 0.05)).toBe(200)
  })

  it('いちばん上を見ていた時は、いちばん上のまま', () => {
    expect(keptScroll(0, 400, 400, 2400, null)).toBe(0)
  })
})

describe('場を開いた時の、カードと枠', () => {
  const version: Version = { number: 1, kind: 'html', htmlWidth: 'pc', fileName: '画面.html', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '2026-12-11T00:00:00.000Z', createdBy: '作る人' }
  const notice = (fixed: boolean): Notice => ({
    number: 1,
    versionNumber: 1,
    lines: [{ color: '#e53935', width: 2, points: [[10, 10], [10, 10]] }],
    word: '一言',
    createdAt: '2026-12-11T00:00:00.000Z',
    createdBy: '作る人',
    lit: false,
    fixed,
    bangs: 1,
    answers: [],
    appearances: [{ versionNumber: 1, move: { sx: 1, sy: 1, tx: 0, ty: 0 } }],
  })
  const page = (notices: Notice[]) => {
    const place: Place = { id: 'abc123', createdAt: '2026-12-11T00:00:00.000Z', createdBy: '作る人', versions: [version], notices }
    const html = renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={place} loading={false} />
      </StaticRouter>,
    )
    return html
  }
  const work = (notices: Notice[]) => /<section\b[^>]*data-part="work"[^>]*>/.exec(page(notices))?.[0] ?? ''

  it('開いた時は、カードがしまってあり、枠を広げる印が付く', () => {
    const shown = page([notice(false)])
    expect(/<li\b[^>]*data-part="card"[^>]*>/.exec(shown)?.[0]).toContain('hidden=""')
    expect(work([notice(false)])).toContain('data-roomy="true"')
    expect(work([notice(false)])).toContain('style="--screen-width:1280px;--screen-ratio:1.6"')
  })

  it('電球に気づきの番号が付く', () => {
    expect(page([notice(false)])).toMatch(/data-part="bulb-number"[^>]*>1<\/span>/)
  })

  it('「ぜんぶ開く」「ぜんぶしまう」と、案内の文が出る', () => {
    const shown = page([notice(false)])
    expect(shown).toContain('data-part="open-all"')
    expect(shown).toContain('data-part="close-all"')
    expect(shown).toContain('電球を押すと、気づきが開きます')
  })

  it('解決していない気づきが無い時は、案内の文もボタンも出ない', () => {
    for (const notices of [[], [notice(true)]]) {
      expect(page(notices)).not.toContain('電球を押すと、気づきが開きます')
      expect(page(notices)).not.toContain('data-part="open-all"')
    }
  })
})
