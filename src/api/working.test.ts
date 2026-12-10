import { afterEach, describe, expect, it, vi } from 'vitest'
import { historyWhat } from '../pages/history-rows.ts'
import { setWorking } from './places.ts'

// 決まり「取り組む」: カードの「取り組む」「取り組みをやめる」で、札を付ける・外す。

afterEach(() => vi.unstubAllGlobals())

describe('「取り組む」の札を付ける・外す（setWorking）', () => {
  it('付ける時は { working: true }、外す時は { working: false } を、名前と一緒に送る', async () => {
    const sent: { url: string; init?: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      sent.push({ url, init })
      const working = (JSON.parse(String(init?.body)) as { working: boolean }).working
      return Response.json({ number: 3, workingBy: working ? '押す人' : null })
    })
    expect((await setWorking('place0000000000a', 3, true, '押す人')).workingBy).toBe('押す人')
    expect((await setWorking('place0000000000a', 3, false, '外す人')).workingBy).toBeNull()
    expect(sent[0].url).toBe('/api/places/place0000000000a/notices/3/work')
    expect(sent[0].init?.method).toBe('PUT')
    expect(new Headers(sent[1].init?.headers).get('X-Name')).toBe(encodeURIComponent('外す人'))
  })

  it('断られた時は、理由の語を持ったエラーを投げる', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'not_found' }, { status: 404 }))
    await expect(setWorking('place0000000000a', 9, true, '押す人')).rejects.toThrow('not_found')
  })

  it('変更の履歴には「取り組み始めた」「取り組みをやめた」と、気づきの番号が出る', () => {
    expect(historyWhat({ kind: 'work_started', noticeNumber: 2, versionNumber: null })).toBe('取り組み始めた（気づき 2）')
    expect(historyWhat({ kind: 'work_stopped', noticeNumber: 2, versionNumber: null })).toBe('取り組みをやめた（気づき 2）')
  })
})
