import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice, Place } from '../api/places.ts'
import { ReviewView } from './ReviewPage.tsx'
import { tabsWithCount } from './review-tabs.ts'

// 決まり「タブ」: レビューの場の、上の帯の下に、つながった場のタブが並ぶ。

const a = 'aaaaaaaaaaaaaaaa'
const b = 'bbbbbbbbbbbbbbbb'
const notice = (number: number, fixed = false): Notice => ({
  number,
  versionNumber: 1,
  lines: [{ color: '#e53935', width: 2, points: [[10, 10], [20, 20]] }],
  word: `一言 ${number}`,
  createdAt: '',
  createdBy: '置く人',
  lit: false,
  fixed,
  bangs: 1,
  answers: [],
})
const place = (id: string, notices: Notice[], tabs?: Place['tabs']): Place => ({
  id,
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '作る人',
  versions: [{ number: 1, kind: 'image', fileName: `${id === a ? 'a' : 'b'}.png`, fileUrl: `/api/places/${id}/versions/1/file`, createdAt: '', createdBy: '作る人' }],
  notices,
  tabs,
})
const view = (shown: Place) =>
  renderToString(
    <StaticRouter location={`/review/${shown.id}`}>
      <ReviewView placeId={shown.id} place={shown} loading={false} />
    </StaticRouter>,
  )
const tabsPart = (html: string) => /<div[^>]*data-part="tabs-slot"[^>]*>([\s\S]*?)<\/nav><\/div>/.exec(html)?.[1] ?? ''

describe('レビューの場のタブ（決まり「タブ」）', () => {
  it('場を1つ作ると、その画面のファイルの名前のタブが1つと、「＋」が出る', () => {
    const html = tabsPart(view(place(a, [], [{ placeId: a, fileName: 'a.png', open: 0 }])))
    expect(html.split('data-part="tab"').length - 1).toBe(1)
    expect(html).toContain('a.png')
    expect(html).toContain('data-part="tab-plus"')
  })

  it('つながった場は、上の帯の下に、作った順に並び、今の場のタブが目立つ', () => {
    const html = view(place(b, [], [
      { placeId: a, fileName: 'a.png', open: 1 },
      { placeId: b, fileName: 'b.png', open: 0 },
    ]))
    expect(html.indexOf('data-part="bar"')).toBeLessThan(html.indexOf('data-part="tabs-slot"'))
    const tabs = tabsPart(html)
    expect(tabs.indexOf('a.png')).toBeLessThan(tabs.indexOf('b.png'))
    expect(tabs).toMatch(new RegExp(`aria-current="page"[^>]*href="/review/${b}"`))
  })

  it('気づきを2つ置いた場のタブに 2 と出て、1つを解決にすると 1 と出る（今の場の数は、手元の数）', () => {
    const tabs = [{ placeId: a, fileName: 'a.png', open: 0 }]
    const countOf = (html: string) => /data-part="tab-count"[^>]*>(\d+) 件</.exec(tabsPart(html))?.[1]
    expect(countOf(view(place(a, [notice(1), notice(2)], tabs)))).toBe('2')
    expect(countOf(view(place(a, [notice(1), notice(2, true)], tabs)))).toBe('1')
  })

  it('今の場の数だけを、手元の数に置き換える', () => {
    const tabs = [
      { placeId: a, fileName: 'a.png', open: 0 },
      { placeId: b, fileName: 'b.png', open: 4 },
    ]
    expect(tabsWithCount(tabs, a, 2)).toEqual([
      { placeId: a, fileName: 'a.png', open: 2 },
      { placeId: b, fileName: 'b.png', open: 4 },
    ])
    expect(tabsWithCount(undefined, a, 2)).toBeUndefined()
  })

  it('タブを閉じるボタンが、どこにも無い', () => {
    const html = tabsPart(view(place(a, [], [{ placeId: a, fileName: 'a.png', open: 0 }])))
    expect(html).not.toMatch(/×|閉じる|とじる/)
  })
})
