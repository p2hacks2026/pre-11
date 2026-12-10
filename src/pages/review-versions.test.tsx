import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { CreatePlaceError, type Notice, type Place, type Version, addVersion, placeNotice } from '../api/places.ts'
import { ReviewView } from './ReviewPage.tsx'
import { afterAddFailed, beforeAdd, htmlWidthFor } from './review-versions.ts'

// 決まり「直した画面」の、画面の側。

afterEach(() => vi.unstubAllGlobals())

describe('「直した画面を足す」で選んだ時', () => {
  const png = { size: 10, type: 'image/png', name: '直した.png' }

  it('画像か HTML を選んで、名前がある時は、送る', () => {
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

  it('断られた時の文', () => {
    expect(afterAddFailed('too_large')).toBe('ファイルが大きすぎます')
    expect(afterAddFailed('unsupported_type')).toBe('画像か HTML を選んでください')
    expect(afterAddFailed('failed')).toBe('直した画面を足せませんでした')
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

describe('直した画面を送る（addVersion）', () => {
  function fakeFetch(response: Response) {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return response
    })
    return calls
  }

  it('POST /api/places/:placeId/versions に、ファイルそのものを送り、できた版の番号を返す', async () => {
    const calls = fakeFetch(Response.json({ number: 2 }, { status: 201 }))
    const file = new File(['<p>a</p>'], '直した.html', { type: 'text/html' })
    expect(await addVersion('ab/c', file, '直す 人', 'pc')).toBe(2)
    expect(calls[0].url).toBe('/api/places/ab%2Fc/versions')
    expect(calls[0].init.method).toBe('POST')
    expect(calls[0].init.body).toBe(file)
    const headers = new Headers(calls[0].init.headers)
    expect(headers.get('Content-Type')).toBe('text/html')
    expect(headers.get('X-Html-Width')).toBe('pc')
    expect(headers.get('X-Name')).toBe(encodeURIComponent('直す 人'))
    expect(headers.get('X-File-Name')).toBe(encodeURIComponent('直した.html'))
  })

  it('断られた時は、理由の語を持ったエラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'too_large' }, { status: 413 }))
    const error = await addVersion('abc', new File(['a'], 'a.png', { type: 'image/png' }), '人', 'phone').catch((caught: unknown) => caught)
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

describe('レビューの場に、全部の版を並べる', () => {
  const notice = (number: number, versionNumber: number, lit = false): Notice => ({
    number,
    versionNumber,
    lit,
    bangs: 1,
    answers: [],
    lines: [{ color: '#e53935', width: 2, points: [[10 * number, 20], [10 * number + 5, 25]] }],
    word: '',
    createdAt: '2026-12-10T00:00:00.000Z',
    createdBy: '置く人',
  })
  const place: Place = {
    id: 'abc123',
    createdAt: '2026-12-10T00:00:00.000Z',
    createdBy: '作る人',
    versions: [version(1), version(2, { kind: 'html', htmlWidth: 'phone', fileName: '画面2.html' }), version(3)],
    notices: [notice(1, 1), notice(2, 1, true), notice(3, 3)],
  }
  const shown = renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  )
  const cards = shown.split('data-part="version"').slice(1)

  it('版が、足した順に、左から並ぶ。いちばん新しい版は、いちばん右', () => {
    expect(cards).toHaveLength(3)
    expect(cards.map((card) => /<span>(版 \d+)<\/span>/.exec(card)?.[1])).toEqual(['版 1', '版 2', '版 3'])
    expect(cards.map((card) => /data-latest="(\w+)"/.exec(card)?.[1])).toEqual(['false', 'false', 'true'])
  })

  it('版ごとの見出しに、その版の気づきの数と、明かりが点いた数が出る', () => {
    expect(cards.map((card) => /<span>(気づき \d+)<\/span>/.exec(card)?.[1])).toEqual(['気づき 2', '気づき 0', '気づき 1'])
    expect(cards.map((card) => /<span>(明かり \d+)<\/span>/.exec(card)?.[1])).toEqual(['明かり 1', '明かり 0', '明かり 0'])
    // 上の帯の数は、全部の版を合わせた数
    expect(/data-part="lit-count"[^>]*>(\d+)</.exec(shown)?.[1]).toBe('1')
  })

  it('前の版の画面にも、そこに置いた気づきの印が出る', () => {
    expect(cards.map((card) => card.split('data-part="mark"').length - 1)).toEqual([2, 0, 1])
  })

  it('場の気づきの数は、全部の版を合わせた数', () => {
    expect(/data-part="notice-count"[^>]*>(\d+)</.exec(shown)?.[1]).toBe('3')
  })

  it('前の版の画像は、見える所に近づくまで読まない。いちばん新しい版は、すぐ読む', () => {
    const image = (card: string) => /<img\b[^>]*data-part="version-image"[^>]*>/.exec(card)?.[0] ?? ''
    expect(image(cards[0])).toContain('loading="lazy"')
    expect(image(cards[2])).not.toContain('loading="lazy"')
  })

  it('前の版の HTML も、HTML のまま出る（「触る」の時に押せる）', () => {
    expect(cards[1]).toContain('data-part="version-html"')
    expect(cards[1]).toContain('sandbox="allow-scripts"')
  })

  it('「直した画面を足す」で、端末の画像か HTML を選べる', () => {
    const input = /<input\b[^>]*data-part="version-file"[^>]*>/.exec(shown)?.[0] ?? ''
    expect(input).toContain('type="file"')
    expect(input).toContain('image/png')
    expect(input).toContain('text/html')
    expect(/<button\b[^>]*data-part="add-version"[^>]*>/.exec(shown)?.[0]).not.toContain('disabled')
  })
})
