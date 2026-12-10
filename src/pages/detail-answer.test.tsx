import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Answer, type Place, placeAnswer } from '../api/places.ts'
import { DetailView } from './DetailPage.tsx'
import { answerMessages, answerPen, beforeAnswer, wordAfterPlaced } from './detail-answer.ts'
import { penColors } from './review-pen.ts'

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

  it('答えの線のペンは、ペンの色の1つ', () => {
    expect(penColors.map((choice) => choice.color)).toContain(answerPen.color)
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

describe('気づきの詳細に出る答え', () => {
  const answers: Answer[] = [
    { number: 1, versionNumber: 1, lines: [], word: '一言だけの答え', createdAt: '', createdBy: 'Aさん' },
    { number: 2, versionNumber: 1, lines: [line], word: '', createdAt: '', createdBy: 'Bさん' },
  ]
  const place = (list: Answer[]): Place => ({
    id: 'abc123',
    createdAt: '',
    createdBy: '作る人',
    versions: [{ number: 1, kind: 'image', fileName: '画面 1.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作る人' }],
    notices: [{ number: 1, versionNumber: 1, lines: [{ ...line, color: '#e53935' }], word: '', createdAt: '', createdBy: '見る人', lit: false, bangs: 1, answers: list }],
  })
  const view = (target: Place | null) =>
    renderToString(
      <StaticRouter location="/review/abc123/detail/1">
        <DetailView placeId="abc123" noticeId="1" place={target} loading={false} />
      </StaticRouter>,
    )
  const items = (shown: string) => (/data-part="answers"[^>]*>([\s\S]*?)<\/ol>/.exec(shown)?.[1] ?? '').split('data-part="answer"').slice(1)

  it('置いた順に、全部の答えが出る（AT-3）。一言と、置いた人の名前が出る（AT-1）', () => {
    const list = items(view(place(answers)))
    expect(list).toHaveLength(2)
    expect(list[0]).toContain('一言だけの答え')
    expect(list[0]).toContain('Aさん')
    expect(list[1]).toContain('Bさん')
  })

  it('線がある答えは、線を描いた版の画面の上に、その線が出る（AT-4）。一言だけの答えには、画面を出さない', () => {
    const list = items(view(place(answers)))
    expect(list[0]).not.toContain('data-part="answer-screen"')
    expect(list[1]).toContain('data-part="answer-screen"')
    expect(list[1]).toContain('src="/api/places/abc123/versions/1/file"')
    expect(list[1]).toContain('points="10,20 30,40"')
  })

  it('答えが無い気づきは、一覧が空。場が無い時は、見本の答えが出る', () => {
    expect(items(view(place([])))).toHaveLength(0)
    expect(items(view(null))).toHaveLength(1)
  })

  it('答えを描くのは、気づきが出ている、いちばん新しい版の画面。開いた時は、まだ描けない（「答えを描く」を押す前）', () => {
    const shown = view(place([]))
    expect(shown.split('data-answer-screen="true"').length - 1).toBe(1)
    expect(shown).toMatch(/data-part="draw-answer"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*data-part="draw-answer"/)
  })
})
