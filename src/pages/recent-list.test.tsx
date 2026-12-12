import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import RecentPlaces, { PlaceTag } from './RecentPlaces.tsx'

// 決まり「前に入った場」の、夜のビル群の窓と札に出る物。

const places = [
  { placeId: 'aaa', fileName: 'home.png', repo: null },
  { placeId: 'bbb', fileName: 'index.html', repo: 'owner/app' },
]
type Counts = Parameters<typeof RecentPlaces>[0]['counts']
const inRouter = (node: React.ReactNode) => renderToString(<StaticRouter location="/">{node}</StaticRouter>).replaceAll('<!-- -->', '')
const render = (counts: Counts, list = places) => inRouter(<RecentPlaces places={list} counts={counts} onRemove={() => {}} />)
const tag = (place: (typeof places)[number], counts: Counts) => inRouter(<PlaceTag place={place} counts={counts} onRemove={() => {}} />)
const windows = (html: string) => html.match(/<button[^>]*data-part="recent-window"[^>]*>/g) ?? []

describe('前に入った場の窓', () => {
  it('覚えた場が無い時は、ビル群も窓も出ない', () => {
    expect(render(null, [])).toBe('')
  })

  it('覚えた場1つが窓1つ（ボタン）。新しい順（渡した順）に並ぶ', () => {
    const html = render(null)
    const found = windows(html)
    expect(found).toHaveLength(2)
    expect(html.indexOf('data-place-id="aaa"')).toBeLessThan(html.indexOf('data-place-id="bbb"'))
    expect(html).toContain('data-part="recent-building"')
  })

  it('札は、窓に合わせるか押すまで出ない', () => {
    const html = render(new Map([['aaa', { placeId: 'aaa', open: 2, lit: 1 }]]))
    expect(html).not.toContain('data-part="recent-tag"')
    expect(html).not.toContain('>開く<')
    expect(html).not.toContain('>外す<')
  })

  it('灯った明かりが1つ以上ある場の窓だけが灯る。0 の場と、数を読んでいる間は灯らない', () => {
    const counts = new Map([
      ['aaa', { placeId: 'aaa', open: 2, lit: 1 }],
      ['bbb', { placeId: 'bbb', open: 0, lit: 0 }],
    ])
    const found = windows(render(counts))
    expect(found[0]).toContain('data-state="lit"')
    expect(found[1]).toContain('data-state="dark"')
    for (const one of windows(render(null))) expect(one).toContain('data-state="dark"')
  })

  it('無くなった場の窓は、灯らず、読み上げは「この場は、開けません」', () => {
    const found = windows(render(new Map([['aaa', { placeId: 'aaa', open: 0, lit: 3 }]])))
    expect(found[1]).toContain('data-state="gone"')
    expect(found[1]).toContain('aria-label="この場は、開けません"')
  })

  it('窓ごとに、読み上げ用に、場の名前（GitHub の場はリポジトリの名前も）と2つの数を言葉で伝える', () => {
    const found = windows(
      render(
        new Map([
          ['aaa', { placeId: 'aaa', open: 2, lit: 1 }],
          ['bbb', { placeId: 'bbb', open: 0, lit: 5 }],
        ]),
      ),
    )
    expect(found[0]).toContain('aria-label="home.png。解決していない気づき 2、灯った明かり 1"')
    expect(found[1]).toContain('aria-label="owner/app index.html。解決していない気づき 0、灯った明かり 5"')
  })

  it('20個の場は、20個の窓になる', () => {
    const many = Array.from({ length: 20 }, (_, index) => ({ placeId: `p${index}`, fileName: `f${index}.png`, repo: null }))
    const html = render(null, many)
    expect(windows(html)).toHaveLength(20)
    expect(html.indexOf('data-place-id="p0"')).toBeLessThan(html.indexOf('data-place-id="p19"'))
  })
})

describe('前に入った場の札', () => {
  it('名前（GitHub の場は、その前にリポジトリの名前）と、2つの数と、「開く」「外す」が出る。「開く」は、その場へ', () => {
    const html = tag(places[1], new Map([['bbb', { placeId: 'bbb', open: 3, lit: 4 }]]))
    expect(html.indexOf('owner/app')).toBeLessThan(html.indexOf('index.html'))
    expect(html).toContain('解決していない気づき 3')
    expect(html).toContain('灯った明かり 4')
    expect(html).toMatch(/<a[^>]*href="\/review\/bbb"[^>]*>開く<\/a>/)
    expect(html).toMatch(/<button[^>]*>外す<\/button>/)
  })

  it('数を読んでいる間と、読めなかった時は、名前だけを出す（「開く」で入れる）', () => {
    const html = tag(places[0], null)
    expect(html).toContain('home.png')
    expect(html).toContain('href="/review/aaa"')
    expect(html).not.toContain('解決していない気づき')
    expect(html).not.toContain('開けません')
  })

  it('無くなった場は、名前の代わりに「この場は、開けません」が出て、「開く」は出ない（「外す」は押せる）', () => {
    const html = tag(places[0], new Map())
    expect(html).toContain('この場は、開けません')
    expect(html).not.toContain('home.png')
    expect(html).not.toContain('href=')
    expect(html).not.toContain('>開く<')
    expect(html).toMatch(/<button[^>]*>外す<\/button>/)
  })
})
