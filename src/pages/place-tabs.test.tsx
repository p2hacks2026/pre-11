import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import PlaceTabs from './PlaceTabs.tsx'

// 決まり「タブ」: 上の帯の下に、つながった場のタブが、作った順に並ぶ。

const a = 'aaaaaaaaaaaaaaaa'
const b = 'bbbbbbbbbbbbbbbb'
const render = (node: React.ReactNode) => renderToString(<StaticRouter location={`/review/${a}`}>{node}</StaticRouter>)
const tabs = [
  { placeId: a, fileName: 'a.html', open: 2 },
  { placeId: b, fileName: 'b.html', open: 0 },
]

describe('タブ（PlaceTabs）', () => {
  it('つながった場ごとに1つ、作った順に、名前と、解決していない気づきの数が出る', () => {
    const html = render(<PlaceTabs tabs={tabs} placeId={a} />)
    expect(html.split('data-part="tab"').length - 1).toBe(2)
    expect(html.indexOf('a.html')).toBeLessThan(html.indexOf('b.html'))
    expect(html).toMatch(/data-part="tab-name">a\.html<\/span><span[^>]*data-part="tab-count"[^>]*>2 件<\/span>/)
    expect(html).toMatch(/data-part="tab-name">b\.html<\/span><span[^>]*data-part="tab-count"[^>]*>0 件<\/span>/)
  })

  it('タブを押すと、その場のレビューの場へ。今見ている場のタブだけが、目立つ（aria-current）', () => {
    const html = render(<PlaceTabs tabs={tabs} placeId={a} />)
    expect(html).toMatch(new RegExp(`<a[^>]*aria-current="page"[^>]*href="/review/${a}"`))
    expect(html).toMatch(new RegExp(`<a[^>]*href="/review/${b}"`))
    expect(html.split('aria-current="page"').length - 1).toBe(1)
  })

  it('タブの右に「＋」があり、押すと、今の場を持って、新しく始める画面へ', () => {
    const html = render(<PlaceTabs tabs={tabs} placeId={a} />)
    expect(html).toMatch(new RegExp(`<a[^>]*data-part="tab-plus"[^>]*href="/new\\?from=${a}"[^>]*>＋</a>`))
    expect(html.indexOf('data-part="tab-plus"')).toBeGreaterThan(html.lastIndexOf('data-part="tab"'))
  })

  it('「＋」を使っていない場では、タブは1つ。タブを閉じるボタンは無い', () => {
    const html = render(<PlaceTabs tabs={[{ placeId: a, fileName: 'a.png', open: 0 }]} placeId={a} />)
    expect(html.split('data-part="tab"').length - 1).toBe(1)
    expect(html).not.toMatch(/×|閉じる|とじる/)
    // tabs が無い（古い見本）時も、今の場の1つを出す
    expect(render(<PlaceTabs tabs={undefined} placeId={a} fileName="a.png" />)).toContain('a.png')
  })
})
