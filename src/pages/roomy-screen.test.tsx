import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place, Version } from '../api/places.ts'
import { roomyStyleOf } from './roomy-screen.ts'
import { ReviewView } from './ReviewPage.tsx'

// 気づきのカードが無い時に、画面の枠を広げる（#174）。

describe('枠を広げる時の、幅と割合（roomyStyleOf）', () => {
  const image = { src: '/a', width: 1200, height: 600 }

  it('HTML の版は、選んだ幅の大きさ', () => {
    expect(roomyStyleOf('pc', null, '/a')).toEqual({ '--screen-width': '1280px', '--screen-ratio': 1.6 })
    expect(roomyStyleOf('phone', null, '/a')).toEqual({ '--screen-width': '375px', '--screen-ratio': 375 / 812 })
  })

  it('画像の版は、今出ている画像の大きさ', () => {
    expect(roomyStyleOf(undefined, image, '/a')).toEqual({ '--screen-width': '1200px', '--screen-ratio': 2 })
  })

  it('前の画像の大きさは、使わない', () => {
    expect(roomyStyleOf(undefined, image, '/b')).toBeUndefined()
    expect(roomyStyleOf(undefined, null, '/a')).toBeUndefined()
  })

  it('幅か高さが 0 の時は、何も付けない', () => {
    expect(roomyStyleOf(undefined, { src: '/a', width: 0, height: 600 }, '/a')).toBeUndefined()
    expect(roomyStyleOf(undefined, { src: '/a', width: 1200, height: 0 }, '/a')).toBeUndefined()
    expect(roomyStyleOf(undefined, { src: '/a', width: 0, height: 0 }, '/a')).toBeUndefined()
  })
})

describe('レビューの場の、枠を広げる印', () => {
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
  const work = (notices: Notice[]) => {
    const place: Place = { id: 'abc123', createdAt: '2026-12-11T00:00:00.000Z', createdBy: '作る人', versions: [version], notices }
    const html = renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={place} loading={false} />
      </StaticRouter>,
    )
    return /<section\b[^>]*data-part="work"[^>]*>/.exec(html)?.[0] ?? ''
  }

  it('気づきが 0 件の時は、印と、幅・割合が付く', () => {
    expect(work([])).toContain('data-roomy="true"')
    expect(work([])).toContain('style="--screen-width:1280px;--screen-ratio:1.6"')
  })

  it('気づきがある時は、付かない', () => {
    expect(work([notice(false)])).toContain('data-roomy="false"')
    expect(work([notice(false)])).not.toContain('--screen-')
  })

  it('解決した気づきだけの時は、カードが無いので、付く', () => {
    expect(work([notice(true)])).toContain('data-roomy="true"')
  })
})
