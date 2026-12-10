import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { createPlace } from '../api/places.ts'
import { GithubView } from './GithubPage.tsx'
import { backPath, fromPlaceOf, newPath } from './new-place.ts'

// 決まり「タブ」のうち、レビューの場の「＋」から来た時の、新しく始める画面の分。

const from = 'abcdefghij012345'
const render = (location: string) =>
  renderToString(
    <StaticRouter location={location}>
      <App />
    </StaticRouter>,
  )

afterEach(() => vi.unstubAllGlobals())

describe('「＋」から来た時の、新しく始める画面（決まり「タブ」）', () => {
  it('Discord の知らせ先の欄が出ず、「戻る」は、元のレビューの場へ', () => {
    const html = render(`/new?from=${from}`)
    expect(html).not.toContain('Discord の知らせ先')
    expect(html).not.toContain('data-part="discord"')
    expect(html).toMatch(new RegExp(`<a[^>]*href="/review/${from}"[^>]*>戻る</a>`))
  })

  it('「GitHub から取り込む」は、元の場を持ったまま、GitHub から選ぶへ', () => {
    const html = render(`/new?from=${from}`)
    expect(html).toMatch(new RegExp(`<a[^>]*href="/github\\?from=${from}"[^>]*>GitHub から取り込む</a>`))
  })

  it('「＋」から来ていない時は、今までどおり（Discord の欄が出て、「戻る」は、はじめへ）', () => {
    const html = render('/new')
    expect(html).toContain('data-part="discord"')
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>戻る<\/a>/)
  })

  it('元の場の番号の形でない物は、「＋」から来ていない時と同じに扱う', () => {
    for (const search of ['', '?from=', '?from=short', '?from=ABCDEFGHIJ012345', `?from=${from}x`, '?from=%2F%2Fevil.test%2Fxxxxxx']) {
      expect(fromPlaceOf(search), search).toBeNull()
    }
    expect(fromPlaceOf(`?from=${from}`)).toBe(from)
    expect(newPath(null)).toBe('/new')
    expect(newPath(from)).toBe(`/new?from=${from}`)
    expect(backPath(null)).toBe('/')
    expect(backPath(from)).toBe(`/review/${from}`)
  })

  it('GitHub から選ぶ画面の「閉じる」は、元の場を持ったまま、新しく始める画面へ', () => {
    const props = {
      login: 'in' as const,
      repos: { status: 'ready' as const, repos: [], installUrl: null },
      selectedRepoId: null,
      onSelectRepo: () => {},
      branches: { status: 'idle' as const },
      branch: null,
      onSelectBranch: () => {},
      files: { status: 'idle' as const },
      selectedPath: null,
      onSelectPath: () => {},
      onImport: () => {},
    }
    const view = (back?: string) =>
      renderToString(
        <StaticRouter location="/github">
          <GithubView {...props} back={back} />
        </StaticRouter>,
      )
    expect(view(newPath(from))).toMatch(new RegExp(`<a[^>]*href="/new\\?from=${from}"[^>]*>閉じる</a>`))
    expect(view()).toMatch(/<a[^>]*href="\/new"[^>]*>閉じる<\/a>/)
  })

  it('場を作る時に、元の場の番号を X-From-Place で送る（知らせ先は送らない）', async () => {
    const sent: Headers[] = []
    vi.stubGlobal('fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new Headers(init?.headers))
      return Response.json({ placeId: 'newplace00000000' }, { status: 201 })
    })
    const file = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'b.png', { type: 'image/png' })
    expect(await createPlace(file, '作る人', undefined, 'phone', '', null, from)).toBe('newplace00000000')
    expect(sent[0].get('X-From-Place')).toBe(from)
    expect(sent[0].has('X-Discord-Webhook')).toBe(false)
    await createPlace(file, '作る人')
    expect(sent[1].has('X-From-Place')).toBe(false)
  })
})
