import { afterEach, describe, expect, it, vi } from 'vitest'
import { CreatePlaceError, addBang, createPlace, fetchHistory, fetchPlace, openPlace, placeNotice, setFixed } from './places.ts'

// 通信（fetch）を、まねに差し替えて、何を送るか・返事をどう読むかを確かめる。

type Call = { url: string; init: RequestInit | undefined }

/** 決めた返事を返す、fetch のまね。呼ばれた中身を calls に残す */
function fakeFetch(response: Response) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return response
  })
  return calls
}
const headersOf = (call: Call) => new Headers(call.init?.headers)

afterEach(() => vi.unstubAllGlobals())

describe('場を作る（createPlace）', () => {
  const file = new File([new Uint8Array([1, 2, 3])], '画面 1.png', { type: 'image/png' })

  it('ファイルそのものを、POST /api/places に送る。名前とファイルの名前は、URL 用の形に直す', async () => {
    const calls = fakeFetch(Response.json({ placeId: 'abc123' }, { status: 201 }))
    expect(await createPlace(file, '見る 人')).toBe('abc123')

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('/api/places')
    expect(calls[0].init?.method).toBe('POST')
    expect(calls[0].init?.body).toBe(file)
    const headers = headersOf(calls[0])
    expect(headers.get('Content-Type')).toBe('image/png')
    expect(headers.get('X-Name')).toBe(encodeURIComponent('見る 人'))
    expect(headers.get('X-File-Name')).toBe(encodeURIComponent('画面 1.png'))
    // 日本語をそのまま入れると、ブラウザが送れない。英数字と記号だけになっている事
    expect(headers.get('X-Name')).toMatch(/^[\x21-\x7e]+$/)
    expect(headers.get('X-File-Name')).toMatch(/^[\x21-\x7e]+$/)
  })

  it('送るのをやめる合図（signal）を、そのまま渡す', async () => {
    const calls = fakeFetch(Response.json({ placeId: 'abc123' }, { status: 201 }))
    const controller = new AbortController()
    await createPlace(file, '見る人', controller.signal)
    expect(calls[0].init?.signal).toBe(controller.signal)
  })

  it('断られた時は、理由（error の語）を持ったエラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'too_large' }, { status: 413 }))
    const error = await createPlace(file, '見る人').catch((thrown: unknown) => thrown)
    expect(error).toBeInstanceOf(CreatePlaceError)
    expect((error as CreatePlaceError).reason).toBe('too_large')
  })

  it('返事が読めない時と、場の番号が無い時は、理由が failed のエラーを投げる', async () => {
    for (const response of [new Response('<html>こわれた返事</html>', { status: 500 }), Response.json({}, { status: 201 })]) {
      fakeFetch(response)
      const error = await createPlace(file, '見る人').catch((thrown: unknown) => thrown)
      expect(error).toBeInstanceOf(CreatePlaceError)
      expect((error as CreatePlaceError).reason).toBe('failed')
    }
  })
})

describe('気づきを置く（placeNotice）', () => {
  const notice = { lines: [{ color: '#e53935', width: 2, points: [[10, 20], [30, 40]] as [number, number][] }], word: '一言', sketch: [] }
  const placed = { number: 1, versionNumber: 1, ...notice, createdAt: '2026-12-10T00:00:00.000Z', createdBy: '見る 人' }

  it('線と一言を JSON にして、POST /api/places/:placeId/notices に送り、置いた気づきを返す', async () => {
    const calls = fakeFetch(Response.json(placed, { status: 201 }))
    expect(await placeNotice('a#b', notice, '見る 人')).toEqual(placed)
    expect(calls[0].url).toBe('/api/places/a%23b/notices')
    expect(calls[0].init?.method).toBe('POST')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual(notice)
    const headers = headersOf(calls[0])
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('X-Name')).toBe(encodeURIComponent('見る 人'))
  })

  it('断られた時と、返事が読めない時は、エラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'no_lines' }, { status: 400 }))
    await expect(placeNotice('abc123', notice, '見る人')).rejects.toThrow('no_lines')
    fakeFetch(new Response('<html>こわれた返事</html>', { status: 500 }))
    await expect(placeNotice('abc123', notice, '見る人')).rejects.toThrow('failed')
  })
})

describe('場を読む（fetchPlace）', () => {
  const place = { id: 'a#b', createdAt: '2026-12-09T00:00:00.000Z', createdBy: '見る人', versions: [], notices: [] }

  it('場の番号を、URL に入れられる形に直して読み、返ってきた場を返す', async () => {
    const calls = fakeFetch(Response.json(place))
    expect(await fetchPlace('a#b')).toEqual(place)
    expect(calls[0].url).toBe('/api/places/a%23b')
    expect(calls[0].init?.method ?? 'GET').toBe('GET')
  })

  it('無い場（404）は、エラーにせず、null を返す', async () => {
    fakeFetch(Response.json({ error: 'not_found' }, { status: 404 }))
    expect(await fetchPlace('zzzz')).toBeNull()
  })

  it('ほかの失敗（500 など）は、エラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'broken' }, { status: 500 }))
    await expect(fetchPlace('abc123')).rejects.toThrow('場を読めませんでした')
  })
})

describe('「直す!」を付ける・外す（setFixed）', () => {
  it('{ fixed } を JSON にして、PUT /api/places/:placeId/notices/:number/fix に送り、変えた後の気づきを返す', async () => {
    const notice = { number: 2, versionNumber: 1, lines: [], word: '', createdAt: '', createdBy: '見る人', lit: false, fixed: true, bangs: 1 }
    const calls = fakeFetch(Response.json(notice))
    expect(await setFixed('a/b', 2, true, '別の 人')).toEqual(notice)
    expect(calls[0].url).toBe('/api/places/a%2Fb/notices/2/fix')
    expect(calls[0].init?.method).toBe('PUT')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ fixed: true })
    expect(headersOf(calls[0]).get('X-Name')).toBe(encodeURIComponent('別の 人'))
  })

  it('断られた時と、返事が読めない時は、エラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'not_found' }, { status: 404 }))
    await expect(setFixed('abc', 9, true, '見る人')).rejects.toThrow('not_found')
    fakeFetch(new Response('壊れた返事', { status: 200 }))
    await expect(setFixed('abc', 1, true, '見る人')).rejects.toThrow('failed')
  })
})

describe('「!」を足す（addBang）', () => {
  it('POST /api/places/:placeId/notices/:number/bangs に、名前を付けて送り、足した後の気づきを返す', async () => {
    const notice = { number: 3, versionNumber: 1, lines: [], word: '', createdAt: '', createdBy: '見る人', lit: false, bangs: 2 }
    const calls = fakeFetch(Response.json(notice))
    expect(await addBang('a/b', 3, '別の 人')).toEqual(notice)
    expect(calls[0].url).toBe('/api/places/a%2Fb/notices/3/bangs')
    expect(calls[0].init?.method).toBe('POST')
    expect(headersOf(calls[0]).get('X-Name')).toBe(encodeURIComponent('別の 人'))
  })

  it('断られた時と、返事が読めない時は、エラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'no_name' }, { status: 400 }))
    await expect(addBang('abc', 1, '')).rejects.toThrow('no_name')
    fakeFetch(new Response('壊れた返事', { status: 200 }))
    await expect(addBang('abc', 1, '見る人')).rejects.toThrow('failed')
  })
})

describe('場を作る時の、Discord の知らせ先（決まり「Discord への知らせ」）', () => {
  const file = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' })

  it('入れた時は、X-Discord-Webhook に、URL 用の形に直して送る。入れていない時は、送らない', async () => {
    const hook = 'https://discord.com/api/webhooks/123/test-token'
    const calls = fakeFetch(Response.json({ placeId: 'abc123' }, { status: 201 }))
    await createPlace(file, '見る人', undefined, 'phone', ` ${hook} `)
    expect(headersOf(calls[0]).get('X-Discord-Webhook')).toBe(encodeURIComponent(hook))
    const again = fakeFetch(Response.json({ placeId: 'abc123' }, { status: 201 }))
    await createPlace(file, '見る人')
    expect(headersOf(again[0]).has('X-Discord-Webhook')).toBe(false)
  })
})

describe('変更の履歴を読む（fetchHistory）', () => {
  it('GET /api/places/:placeId/history の行を返す。無い場は null', async () => {
    const rows = [{ id: 1, kind: 'place_created', noticeNumber: null, versionNumber: 1, createdAt: '', createdBy: '作る人' }]
    const calls = fakeFetch(Response.json({ rows }))
    expect(await fetchHistory('a/b')).toEqual(rows)
    expect(calls[0].url).toBe('/api/places/a%2Fb/history')
    fakeFetch(Response.json({ error: 'not_found' }, { status: 404 }))
    expect(await fetchHistory('zzz')).toBeNull()
  })

  it('ほかの失敗と、返事が読めない時は、エラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'failed' }, { status: 500 }))
    await expect(fetchHistory('abc')).rejects.toThrow('変更の履歴を読めませんでした')
    fakeFetch(Response.json({}))
    await expect(fetchHistory('abc')).rejects.toThrow('変更の履歴を読めませんでした')
  })
})

describe('合言葉で場を開く（openPlace、決まり「途中の場を開く」）', () => {
  it('合言葉を JSON で POST /api/places/open に送り、場の番号を返す。無い時は null', async () => {
    const calls = fakeFetch(Response.json({ placeId: 'abc123' }))
    expect(await openPlace('ab12cd34')).toBe('abc123')
    expect(calls[0].url).toBe('/api/places/open')
    expect(calls[0].init?.method).toBe('POST')
    expect(calls[0].init?.body).toBe(JSON.stringify({ password: 'ab12cd34' }))
    fakeFetch(Response.json({ error: 'not_found' }, { status: 404 }))
    expect(await openPlace('zzzzzzzz')).toBeNull()
  })

  it('思っていない失敗の時は、エラーを投げる', async () => {
    fakeFetch(Response.json({ error: 'failed' }, { status: 500 }))
    await expect(openPlace('ab12cd34')).rejects.toThrow()
  })
})
