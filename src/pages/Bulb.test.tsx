import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place, Version } from '../api/places.ts'
import { BulbMark, PICTURE_SCALE } from './Bulb.tsx'
import RecentPlaces from './RecentPlaces.tsx'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「電球の絵」: 電球は、デザイナーが描いた絵（小さい写し）で出る

const pictureSrc = (html: string) => [...html.matchAll(/<img[^>]*data-part="bulb-picture"[^>]*>/g)].map((tag) => /src="([^"]*)"/.exec(tag[0])?.[1] ?? '')

describe('BulbMark', () => {
  it('消えた電球は mark-off の写し、灯った電球は mark-on の写し。SVG の「!」は重ねない', () => {
    const off = renderToString(<BulbMark lit={false} />)
    const on = renderToString(<BulbMark lit />)
    expect(pictureSrc(off)).toHaveLength(1)
    expect(pictureSrc(off)[0]).toContain('mark-off-128')
    expect(pictureSrc(on)[0]).toContain('mark-on-128')
    expect(off).toContain('data-lit="false"')
    expect(on).toContain('data-lit="true"')
    expect(off).not.toContain('<svg')
  })

  it('押せる広さと位置は今までどおり（size × size*46/34）。絵は、その箱より大きく描く', () => {
    const html = renderToString(<BulbMark lit={false} size={34} />)
    expect(html).toContain('width:34px;height:46px')
    expect(html).toMatch(new RegExp(`<img[^>]*width="${34 * PICTURE_SCALE}"`))
    expect(html).toContain('pointer-events:none')
  })
})

const version: Version = { number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/a.png', createdAt: '', createdBy: '作る人' }
const notice = (number: number, bangs: number, lit: boolean): Notice => ({
  number,
  versionNumber: 1,
  lines: [{ color: '#000', width: 3, points: [[30, 40], [30, 40]] }],
  word: `一言 ${number}`,
  createdAt: '',
  createdBy: '置く人',
  lit,
  fixed: false,
  bangs,
  answers: [],
})
const place: Place = { id: 'abc123', createdAt: '', createdBy: '作る人', versions: [version], notices: [notice(1, 1, false), notice(2, 3, true)] }

describe('レビューの場の電球', () => {
  const html = renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )

  it('「たしかに」の数に関わらず、解決していない気づきの電球は、どれも消えた絵', () => {
    const inBulbs = [...html.matchAll(/<button\b[^>]*data-part="bulb"[\s\S]*?<\/button>/g)].map((one) => one[0])
    expect(inBulbs).toHaveLength(2)
    for (const bulb of inBulbs) {
      expect(pictureSrc(bulb)[0]).toContain('mark-off-128')
      expect(bulb).toContain('data-lit="false"')
    }
  })

  it('「気づきを追加」ボタンの電球も、絵', () => {
    const button = /<button\b[^>]*data-part="add-notice"[\s\S]*?<\/button>/.exec(html)?.[0] ?? ''
    expect(pictureSrc(button)).toHaveLength(1)
  })
})

describe('はじめの画面の窓', () => {
  it('灯った窓は灯った絵、灯らない窓は消えた絵を、窓の中に出す', () => {
    const counts = new Map([
      ['aaa', { placeId: 'aaa', open: 2, lit: 1 }],
      ['bbb', { placeId: 'bbb', open: 0, lit: 0 }],
    ])
    const html = renderToString(
      <StaticRouter location="/">
        <RecentPlaces
          places={[
            { placeId: 'aaa', fileName: 'a.png', repo: null },
            { placeId: 'bbb', fileName: 'b.png', repo: null },
          ]}
          counts={counts}
          onRemove={() => {}}
        />
      </StaticRouter>,
    )
    const srcs = pictureSrc(html)
    expect(srcs).toHaveLength(2)
    expect(srcs[0]).toContain('mark-on-128')
    expect(srcs[1]).toContain('mark-off-128')
  })
})
