import { afterEach, describe, expect, it, vi } from 'vitest'
import { addVersion, createPlace, screenOfAfter, screenOfVersion } from './places.ts'

// 決まり「移った先の画面」の、GitHub の出どころが無い版（Kotlin の版と、ふつうの HTML の版）の、画面の path の扱い

afterEach(() => vi.unstubAllGlobals())

describe('版の画面の path（screenOfVersion）', () => {
  it('Web のアプリの版は github.screen、出どころ無しの版は screen、元のタブの版は無い', () => {
    expect(screenOfVersion({ github: { repo: 'o/r', branch: 'main', path: '/', webApp: true, screen: '/cart' } })).toBe('/cart')
    expect(screenOfVersion({ screen: '/pay' })).toBe('/pay')
    expect(screenOfVersion({})).toBeUndefined()
    expect(screenOfVersion({ github: { repo: 'o/r', branch: 'main', path: '/' } })).toBeUndefined()
  })
})

describe('直した後の画面の path（screenOfAfter）', () => {
  it('GitHub から取り込んだ物は、その出どころの path', () => {
    expect(screenOfAfter({ github: { repo: 'o/r', branch: 'main', path: '/', screen: '/cart' }, kind: 'html' })).toBe('/cart')
    expect(screenOfAfter({ github: { repo: 'o/r', branch: 'main', path: '/' }, kind: 'html', screen: '/pay' })).toBeUndefined()
  })
  it('端末の HTML は、選んだ時に入れた path を引き継ぐ。画像は引き継がない', () => {
    expect(screenOfAfter({ github: null, kind: 'html', screen: '/cart' })).toBe('/cart')
    expect(screenOfAfter({ github: null, kind: 'html' })).toBeUndefined()
    expect(screenOfAfter({ github: null, kind: 'image', screen: '/cart' })).toBeUndefined()
  })
})

describe('場を作る・版を足す時に送るヘッダー', () => {
  function stub(reply: unknown, status = 201) {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return Response.json(reply, { status })
    })
    return calls
  }
  const html = () => new File(['<p>x</p>'], '/cart', { type: 'text/html' })

  it('移った先のタブ（出どころ無し）を作る時は、X-Screen と X-From-Place と X-Base-Version を送り、X-Github-* は送らない', async () => {
    const calls = stub({ placeId: 'newplace' })
    expect(await createPlace(html(), '見る人', undefined, 'phone', '', null, 'fromplace0000000a', null, 3, '/cart')).toBe('newplace')
    const headers = new Headers(calls[0].init.headers)
    expect(headers.get('X-Screen')).toBe(encodeURIComponent('/cart'))
    expect(headers.get('X-From-Place')).toBe('fromplace0000000a')
    expect(headers.get('X-Base-Version')).toBe('3')
    expect(headers.get('X-File-Name')).toBe(encodeURIComponent('/cart'))
    for (const name of ['X-Github-Repo', 'X-Github-Branch', 'X-Github-Path', 'X-Github-Screen', 'X-Github-Build']) expect(headers.has(name), name).toBe(false)
  })

  it('ふつうに作る時は、X-Screen を送らない', async () => {
    const calls = stub({ placeId: 'p' })
    await createPlace(new File(['x'], 'a.html', { type: 'text/html' }), '見る人')
    expect(new Headers(calls[0].init.headers).has('X-Screen')).toBe(false)
  })

  it('版を足す時は、画面の path を渡しても、X-Screen は送らない（Worker が、タブから引き継ぐ）', async () => {
    const calls = stub({ number: 2 })
    await addVersion('abc123', html(), '直す人', 'phone', { numbers: [1], base: 1 }, null, null, '/cart')
    expect(new Headers(calls[0].init.headers).has('X-Screen')).toBe(false)
  })
})
