import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import RecentPlaces from './RecentPlaces.tsx'

// 決まり「前に入った場」の、一覧に出る物。

const places = [
  { placeId: 'aaa', fileName: 'home.png', repo: null },
  { placeId: 'bbb', fileName: 'index.html', repo: 'owner/app' },
]
const render = (counts: Parameters<typeof RecentPlaces>[0]['counts'], list = places) =>
  renderToString(
    <StaticRouter location="/">
      <RecentPlaces places={list} counts={counts} onRemove={() => {}} />
    </StaticRouter>,
  ).replaceAll('<!-- -->', '')

describe('前に入った場の一覧', () => {
  it('覚えた場が無い時は、何も出ない', () => {
    expect(render(null, [])).toBe('')
  })

  it('名前（GitHub の場は、その前にリポジトリの名前）と、2つの数と、「外す」が出る。行を押すと、その場へ', () => {
    const html = render(
      new Map([
        ['aaa', { placeId: 'aaa', open: 2, lit: 1 }],
        ['bbb', { placeId: 'bbb', open: 0, lit: 0 }],
      ]),
    )
    expect(html).toContain('href="/review/aaa"')
    expect(html).toContain('href="/review/bbb"')
    expect(html).toContain('気づき 2')
    expect(html).toContain('灯った明かり 1')
    expect(html.indexOf('owner/app')).toBeLessThan(html.indexOf('index.html'))
    expect(html.match(/>外す<\/button>/g)).toHaveLength(2)
  })

  it('数を読んでいる間と、読めなかった時は、名前だけを出す（押せば入れる）', () => {
    const html = render(null)
    expect(html).toContain('href="/review/aaa"')
    expect(html).toContain('home.png')
    expect(html).not.toContain('気づき ')
    expect(html).not.toContain('開けません')
  })

  it('無くなった場は、名前の代わりに「この場は、開けません」が出て、押しても入れない（「外す」は押せる）', () => {
    const html = render(new Map([['aaa', { placeId: 'aaa', open: 0, lit: 0 }]]))
    expect(html).toContain('この場は、開けません')
    expect(html).not.toContain('index.html')
    expect(html).not.toContain('href="/review/bbb"')
    expect(html.match(/>外す<\/button>/g)).toHaveLength(2)
  })
})
