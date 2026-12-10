import { afterEach, describe, expect, it, vi } from 'vitest'
import { historyWhat } from '../pages/history-rows.ts'
import { MEMO_FULL_MESSAGE, addMemo } from './places.ts'

// 決まり「ミニメモ」: 「のせる」で、描いた線を受け口に送る。

afterEach(() => vi.unstubAllGlobals())

const line = { color: '#000000', width: 3, points: [[1, 2], [3, 4]] as [number, number][] }

describe('ミニメモに描き足す（addMemo）', () => {
  it('描いた線を、名前と一緒に、その気づきのミニメモの受け口へ送り、足した後の気づきを返す', async () => {
    const sent: { url: string; init?: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      sent.push({ url, init })
      return Response.json({ number: 2, sketch: [line] })
    })
    const notice = await addMemo('place0000000000a', 2, [line], '描く人')
    expect(notice.sketch).toEqual([line])
    expect(sent[0].url).toBe('/api/places/place0000000000a/notices/2/memo')
    expect(sent[0].init?.method).toBe('POST')
    expect(new Headers(sent[0].init?.headers).get('X-Name')).toBe(encodeURIComponent('描く人'))
    expect(JSON.parse(String(sent[0].init?.body))).toEqual({ lines: [line] })
  })

  it('200本を超える時は、memo_full のエラーを投げる。出す文は「これ以上は、描けません」', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'memo_full' }, { status: 409 }))
    await expect(addMemo('place0000000000a', 1, [line], '描く人')).rejects.toThrow('memo_full')
    expect(MEMO_FULL_MESSAGE).toBe('これ以上は、描けません')
  })

  it('変更の履歴には「ミニメモに描いた（気づき 1）」と出る', () => {
    expect(historyWhat({ kind: 'memo_drawn', noticeNumber: 1, versionNumber: null })).toBe('ミニメモに描いた（気づき 1）')
  })
})
