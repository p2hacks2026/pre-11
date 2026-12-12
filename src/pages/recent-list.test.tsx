import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import PlaceBox from './PlaceBox.tsx'
import RecentPlaces from './RecentPlaces.tsx'
import type { CountsState } from './recent-city.ts'

// 決まり「前に入った場」の、夜の街のビルと、選んだ時の箱に出る物。

const places = [
  { placeId: 'aaa', fileName: 'home.png', repo: null },
  { placeId: 'bbb', fileName: 'index.html', repo: 'owner/app' },
]
const loaded = (open: number, lit: number, id = 'aaa'): CountsState => ({ state: 'loaded', byId: new Map([[id, { placeId: id, open, lit }]]) })
const inRouter = (node: React.ReactNode) => renderToString(<StaticRouter location="/">{node}</StaticRouter>).replaceAll('<!-- -->', '')
const render = (counts: CountsState, list = places, selected: string | null = null) =>
  inRouter(<RecentPlaces places={list} counts={counts} selected={selected} onSelect={() => {}} />)
const box = (place: (typeof places)[number], info: Parameters<typeof PlaceBox>[0]['info']) =>
  inRouter(<PlaceBox place={place} info={info} onClose={() => {}} onRemove={() => {}} />)
const buildings = (html: string) => html.match(/<button[^>]*data-part="recent-building"[^>]*>/g) ?? []
const count = (html: string, part: string, state?: string) =>
  (html.match(new RegExp(`<span[^>]*data-part="${part}"${state ? `[^>]*data-state="${state}"` : ''}`, 'g')) ?? []).length

describe('夜の街のビル', () => {
  it('覚えた場が無い時は、街も出ない', () => {
    expect(render({ state: 'loading' }, [])).toBe('')
  })

  it('覚えた場1つがビル1つ（ボタン）。新しい順（渡した順）に左から並ぶ', () => {
    const html = render({ state: 'loading' })
    expect(buildings(html)).toHaveLength(2)
    expect(html.indexOf('data-place-id="aaa"')).toBeLessThan(html.indexOf('data-place-id="bbb"'))
    expect(html).toContain('aria-label="前に入った場"')
  })

  it('ビルに、場の名前（GitHub の場は、リポジトリの名前が先）が出る', () => {
    const html = render({ state: 'loading' })
    expect(html).toContain('>home.png<')
    expect(html).toContain('>owner/app index.html<')
  })

  it('灯った窓が解決した気づきの数、灯らない窓が解決していない気づきの数。灯った窓が先に並ぶ', () => {
    const html = render(loaded(3, 2))
    expect(count(html, 'recent-window', 'lit')).toBe(2)
    expect(count(html, 'recent-window', 'dark')).toBe(3)
    expect(html.indexOf('data-state="lit"')).toBeLessThan(html.indexOf('data-state="dark"'))
  })

  it('気づきが 0 の場は、窓が無く「気づきは、まだ無い」が出る', () => {
    const html = render(loaded(0, 0))
    expect(count(html, 'recent-window')).toBe(0)
    expect(html).toContain('気づきは、まだ無い')
  })

  it('100 個の気づきは、全部は出ず、出せなかった数が「＋◯」で出る', () => {
    const html = render(loaded(60, 40))
    const shown = count(html, 'recent-window')
    expect(shown).toBeLessThan(100)
    const more = Number(/data-part="recent-more"[^>]*>＋(\d+)</.exec(html)?.[1])
    expect(shown + more).toBe(100)
  })

  it('数を読んでいる間と、読めなかった時は、窓も「気づきは、まだ無い」も出さない', () => {
    for (const state of ['loading', 'failed'] as const) {
      const html = render({ state })
      expect(count(html, 'recent-window'), state).toBe(0)
      expect(html, state).not.toContain('気づきは、まだ無い')
    }
  })

  it('無くなった場のビルは、窓が無い。読み上げは「この場は、開けません」', () => {
    const html = render(loaded(1, 1, 'aaa'))
    const second = buildings(html)[1]
    expect(second).toContain('aria-label="owner/app index.html。この場は、開けません"')
    expect(second).toContain('data-state="gone"')
  })

  it('ビルごとに、読み上げ用に、場の名前と2つの数を言葉で伝える。押した印（aria-pressed）が付く', () => {
    const found = buildings(render(loaded(2, 1), places, 'aaa'))
    expect(found[0]).toContain('aria-label="home.png。未解決の気づき 2、解決した気づき 1"')
    expect(found[0]).toContain('aria-pressed="true"')
    expect(found[1]).toContain('aria-pressed="false"')
  })

  it('20個の場は、20個のビルになる。同じ場の列は、描き直しても同じ', () => {
    const many = Array.from({ length: 20 }, (_, index) => ({ placeId: `p${index}`, fileName: `f${index}.png`, repo: null }))
    const html = render({ state: 'loading' }, many)
    expect(buildings(html)).toHaveLength(20)
    expect(render({ state: 'loading' }, many)).toBe(html)
    const cols = new Set(buildings(html).map((one) => /data-cols="(\d)"/.exec(one)?.[1]))
    expect(cols.size).toBeGreaterThan(1)
  })

  it('カーソルを合わせると出る札は、もう無い（ビルを押すまで、箱は出ない）', () => {
    const html = render(loaded(2, 1))
    expect(html).not.toContain('recent-tag')
    expect(html).not.toContain('>外す<')
    expect(html).not.toContain('>途中の場を開く<')
  })
})

describe('選んだ場の箱', () => {
  it('名前、2つの数、「途中の場を開く」「外す」「×」が出る。「途中の場を開く」は、その場へ', () => {
    const html = box(places[1], { open: 3, lit: 4 })
    expect(html).toContain('owner/app index.html')
    expect(html).toMatch(/未解決の気づき：<\/dt><dd[^>]*>3</)
    expect(html).toMatch(/解決した気づき：<\/dt><dd[^>]*>4</)
    expect(html).toMatch(/<a[^>]*href="\/review\/bbb"[^>]*>途中の場を開く<\/a>/)
    expect(html).toMatch(/<button[^>]*>外す<\/button>/)
    expect(html).toMatch(/<button[^>]*aria-label="閉じる"[^>]*>×<\/button>/)
  })

  it('数を読んでいる間は、数を出さない（「途中の場を開く」は使える）', () => {
    const html = box(places[0], 'loading')
    expect(html).toContain('home.png')
    expect(html).toContain('href="/review/aaa"')
    expect(html).not.toContain('未解決の気づき')
    expect(html).not.toContain('読めませんでした')
  })

  it('数を読めなかった時は、数の所に「数を、読めませんでした」が出る。「途中の場を開く」は使える', () => {
    const html = box(places[0], 'failed')
    expect(html).toContain('数を、読めませんでした')
    expect(html).not.toContain('開けません')
    expect(html).toContain('href="/review/aaa"')
  })

  it('無いと分かった場は、名前の代わりに「この場は、開けません」。数と「途中の場を開く」は出ず、「外す」と「×」は出る', () => {
    const html = box(places[0], 'gone')
    expect(html).toContain('この場は、開けません')
    expect(html).not.toContain('home.png')
    expect(html).not.toContain('未解決の気づき')
    expect(html).not.toContain('href=')
    expect(html).toMatch(/<button[^>]*>外す<\/button>/)
    expect(html).toContain('aria-label="閉じる"')
  })
})
