import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { CreatePlaceError, type Version, addVersion, placeNotice } from '../api/places.ts'
import { beforeAdd, htmlWidthFor } from './review-versions.ts'

// 解決の「ファイルから選ぶ」と、版を送る所（決まり「解決」「版」）の、画面の側。

afterEach(() => vi.unstubAllGlobals())

describe('「ファイルから選ぶ」で選んだ時', () => {
  const png = { size: 10, type: 'image/png', name: '直した.png' }

  it('画像か HTML を選んで、名前がある時は、修正後の画面にする', () => {
    expect(beforeAdd(png, ' 直す人 ')).toEqual({ do: 'send', file: png, name: '直す人' })
    const html = { size: 10, type: '', name: '直した.html' }
    expect(beforeAdd(html, '直す人')).toEqual({ do: 'send', file: html, name: '直す人' })
  })

  it('上限より大きいファイルは、送らずに「ファイルが大きすぎます」', () => {
    expect(beforeAdd({ ...png, size: MAX_FILE_BYTES + 1 }, '直す人')).toEqual({ do: 'show', message: 'ファイルが大きすぎます' })
  })

  it('画像でも HTML でもない物は、送らずに「画像か HTML を選んでください」', () => {
    expect(beforeAdd({ size: 10, type: 'application/pdf', name: '資料.pdf' }, '直す人')).toEqual({ do: 'show', message: '画像か HTML を選んでください' })
  })

  it('名前を入れていない端末は、名前を入れる画面へ', () => {
    expect(beforeAdd(png, '')).toEqual({ do: 'go', to: '/name' })
  })

})

const version = (number: number, extra: Partial<Version> = {}): Version => ({
  number,
  kind: 'image',
  fileName: `画面${number}.png`,
  fileUrl: `/api/places/abc123/versions/${number}/file`,
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '作る人',
  ...extra,
})

describe('足す HTML の出る幅', () => {
  it('場の中の、いちばん新しい HTML の版と同じ幅。HTML の版が無い時は、スマホの幅', () => {
    expect(htmlWidthFor([version(1)])).toBe('phone')
    expect(htmlWidthFor([version(1, { kind: 'html', htmlWidth: 'pc' }), version(2)])).toBe('pc')
    expect(htmlWidthFor([version(1, { kind: 'html', htmlWidth: 'pc' }), version(2, { kind: 'html', htmlWidth: 'phone' })])).toBe('phone')
  })
})

describe('解決にする時に送る物（addVersion）', () => {
  function fakeFetch(response: Response) {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return response
    })
    return calls
  }

  it('POST /api/places/:placeId/versions に、ファイルそのものと、解決にする気づきと、前の版の番号を送り、できた版の番号を返す', async () => {
    const calls = fakeFetch(Response.json({ number: 2 }, { status: 201 }))
    const file = new File(['<p>a</p>'], '直した.html', { type: 'text/html' })
    expect(await addVersion('ab/c', file, '直す 人', 'pc', { numbers: [3, 1], base: 1 })).toBe(2)
    expect(calls[0].url).toBe('/api/places/ab%2Fc/versions')
    expect(calls[0].init.method).toBe('POST')
    expect(calls[0].init.body).toBe(file)
    const headers = new Headers(calls[0].init.headers)
    expect(headers.get('Content-Type')).toBe('text/html')
    expect(headers.get('X-Html-Width')).toBe('pc')
    expect(headers.get('X-Name')).toBe(encodeURIComponent('直す 人'))
    expect(headers.get('X-File-Name')).toBe(encodeURIComponent('直した.html'))
    expect(headers.get('X-Solve')).toBe('3,1')
    expect(headers.get('X-Base-Version')).toBe('1')
  })

  it('断られた時は、理由の語を持ったエラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'too_large' }, { status: 413 }))
    const error = await addVersion('abc', new File(['a'], 'a.png', { type: 'image/png' }), '人', 'phone', { numbers: [1], base: 1 }).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(CreatePlaceError)
    expect((error as CreatePlaceError).reason).toBe('too_large')
  })
})

describe('気づきを置く時に、描いた版を送る（placeNotice）', () => {
  it('本文に versionNumber が付く。断られた時は、理由の語のエラー', async () => {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      calls.push(init)
      return Response.json({ error: 'stale_version' }, { status: 409 })
    })
    const error = await placeNotice('abc', { lines: [], word: '', sketch: [] }, '人', 2).catch((caught: unknown) => caught)
    expect(JSON.parse(String(calls[0].body))).toEqual({ lines: [], word: '', sketch: [], versionNumber: 2 })
    expect((error as Error).message).toBe('stale_version')
  })
})
