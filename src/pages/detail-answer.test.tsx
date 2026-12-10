import { afterEach, describe, expect, it, vi } from 'vitest'
import { placeAnswer } from '../api/places.ts'
import { answerMessages, beforeAnswer, wordAfterPlaced } from './detail-answer.ts'

// 決まり「答え」の、気づきの詳細の側

const line = { color: '#1e88e5', width: 2, points: [[10, 20], [30, 40]] as [number, number][] }

describe('「答えとして置く」を押した時（beforeAnswer）', () => {
  const base = { lines: [], word: '', name: '答える人', hasNotice: true, placing: false }

  it('一言だけでも、線だけでも、送る。一言は前後の空白を除き、名前も除く', () => {
    expect(beforeAnswer({ ...base, word: ' 直しました ', name: ' 答える人 ' })).toEqual({ do: 'send', answer: { lines: [], word: '直しました' }, name: '答える人' })
    expect(beforeAnswer({ ...base, lines: [line] })).toEqual({ do: 'send', answer: { lines: [line], word: '' }, name: '答える人' })
  })

  it('線も一言も無い時は、何もしない（置かれない。名前を入れる画面へも移らない）', () => {
    expect(beforeAnswer({ ...base, word: '   ' })).toEqual({ do: 'none' })
    expect(beforeAnswer({ ...base, name: '' })).toEqual({ do: 'none' })
  })

  it('名前を入れていない端末では、名前を入れる画面へ移る', () => {
    expect(beforeAnswer({ ...base, word: 'a', name: '  ' })).toEqual({ do: 'go', to: '/name' })
  })

  it('気づきが無い時と、置いている途中の時は、何もしない', () => {
    expect(beforeAnswer({ ...base, word: 'a', hasNotice: false })).toEqual({ do: 'none' })
    expect(beforeAnswer({ ...base, word: 'a', placing: true })).toEqual({ do: 'none' })
  })

  it('置いた後の一言の欄は、送った時のままなら空。書き換えていたら残す', () => {
    expect(wordAfterPlaced(' 直しました', '直しました')).toBe('')
    expect(wordAfterPlaced('直しました。追記', '直しました')).toBe('直しました。追記')
  })
})

describe('答えを送る（placeAnswer）', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('気づきの答えの受け口へ、線と一言と名前を送り、返ってきた気づきを返す', async () => {
    const calls: [string, RequestInit][] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init])
      return Response.json({ number: 3, answers: [{ number: 1 }] }, { status: 201 })
    })
    const notice = await placeAnswer('a/b', 3, { lines: [], word: 'a' }, '答える人')
    expect(calls[0][0]).toBe('/api/places/a%2Fb/notices/3/answers')
    expect(calls[0][1].method).toBe('POST')
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ lines: [], word: 'a' })
    expect((calls[0][1].headers as Record<string, string>)['X-Name']).toBe(encodeURIComponent('答える人'))
    expect(notice.answers).toHaveLength(1)
  })

  it('断られた時は、理由の語のエラー', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'empty_answer' }, { status: 400 }))
    await expect(placeAnswer('abc', 1, { lines: [], word: '' }, '人')).rejects.toThrow('empty_answer')
  })

  it('描いた版を送る。もう、いちばん新しい版でない時は、stale_version のエラー（決まり「気づきが付いてくる」）', async () => {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      calls.push(init)
      return Response.json({ error: 'stale_version' }, { status: 409 })
    })
    await expect(placeAnswer('abc', 1, { lines: [], word: 'a' }, '人', 2)).rejects.toThrow('stale_version')
    expect(JSON.parse(String(calls[0].body))).toEqual({ lines: [], word: 'a', versionNumber: 2 })
    expect(answerMessages.stale).toBe('新しい版があります。開き直してから描いてください')
  })
})
