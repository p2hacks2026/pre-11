import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'

// 気づきの詳細は、別のページではなく、レビューの場の上に重ねて出る（ポップアップ）
const render = (path: string) =>
  renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )

// 名前を入れた端末か、入れていない端末かを決める
const withName = (storedName: string | null) => {
  vi.stubGlobal('window', { localStorage: { getItem: () => storedName, setItem: () => {} }, location: { origin: '' } })
  // Navigate は、サーバーの側では移らず、何も出さない（その注意の文は、ここでは出さない）
  vi.spyOn(console, 'warn').mockImplementation(() => {})
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('気づきの詳細を、レビューの場の上に重ねて出す', () => {
  it('行き先 /review/:placeId/detail/:noticeId を開くと、後ろにレビューの場、その上に気づきの詳細が出る', () => {
    const html = render('/review/abc123/detail/1')
    const review = html.indexOf('data-screen="review"')
    const detail = html.indexOf('data-screen="detail"')
    expect(review).toBeGreaterThanOrEqual(0)
    // 重ねた物は、レビューの場の後ろ（上に重なる側）に置く
    expect(detail).toBeGreaterThan(review)
    expect(html.slice(review, detail)).toContain('</main>')
  })

  it('重ねた物は、閉じるまで後ろを触れない囲み（dialog）で、暗くした所の中にある', () => {
    const html = render('/review/abc123/detail/1')
    const overlay = html.slice(html.indexOf('data-part="detail-backdrop"'))
    expect(overlay).toMatch(/<section[^>]*role="dialog"/)
    expect(overlay).toMatch(/<section[^>]*aria-modal="true"/)
    expect(overlay).toMatch(/<section[^>]*data-screen="detail"/)
  })

  it('重ねている間は、後ろのレビューの場に触れない（inert）。重ねていない時は触れる', () => {
    const reviewMain = (path: string) => render(path).match(/<main[^>]*data-screen="review"[^>]*>/)?.[0] ?? ''
    expect(reviewMain('/review/abc123/detail/1')).toMatch(/\binert=""/)
    expect(reviewMain('/review/abc123')).not.toMatch(/\binert/)
  })

  it('「閉じる」の行き先は、レビューの場', () => {
    const html = render('/review/abc123/detail/1')
    const close = html.match(/<a[^>]*data-part="close"[^>]*>/)?.[0] ?? ''
    expect(close).toContain('href="/review/abc123"')
  })

  it('レビューの場だけを開いた時は、気づきの詳細は出ない', () => {
    const html = render('/review/abc123')
    expect(html).toContain('data-screen="review"')
    expect(html).not.toContain('data-screen="detail"')
    expect(html).not.toContain('data-part="detail-backdrop"')
  })

  it('名前を入れていない端末でも、気づきの詳細を直接開くと出る（今までどおり、名前は押した時に聞く）', () => {
    withName(null)
    const html = render('/review/abc123/detail/1')
    expect(html).toContain('data-screen="detail"')
  })

  it('名前を入れていない端末で、レビューの場を開くと、今までどおり出ない（名前を入れる画面へ移る）', () => {
    withName(null)
    expect(render('/review/abc123')).not.toContain('data-screen="review"')
  })

  it('変更の履歴は、今までどおり別の画面', () => {
    const html = render('/review/abc123/history')
    expect(html).toContain('data-screen="history"')
    expect(html).not.toContain('data-screen="review"')
  })
})
