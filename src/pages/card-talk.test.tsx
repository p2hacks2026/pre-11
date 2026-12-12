import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Notice, type Place, placeAnswer } from '../api/places.ts'
import { beforeBang, beforeReply, hasBanged, latestReplyLine, mergeTalk, remember, replyText, talkMessages } from './card-talk.ts'
import { CardReplyForm } from './CardTalk.tsx'
import { ReviewView } from './ReviewPage.tsx'
import type { CardTalk } from './use-card-talk.ts'

// 決まり「「たしかに」」「返信」「ひろげる」

const reply = (number: number, word: string) => ({ number, versionNumber: 1, lines: [], word, createdAt: '', createdBy: `人${number}` })
const notice: Notice = {
  number: 1,
  versionNumber: 1,
  lines: [{ color: '#e53935', width: 2, points: [[10, 20], [10, 20]] }],
  word: '端が切れている',
  createdAt: '',
  createdBy: '置いた人',
  lit: false,
  bangs: 1,
  bangNames: [],
  answers: [],
}

describe('「たしかに」', () => {
  it('置いた人も、1回は送れる。2回目は、送らず、文も出さない（ボタンが明かりの色のまま）', () => {
    expect(beforeBang({ notice, name: '置いた人', sending: false })).toEqual({ do: 'send', name: '置いた人' })
    const pressed = { ...notice, bangs: 2, bangNames: ['置いた人'] }
    expect(hasBanged(pressed, '置いた人')).toBe(true)
    expect(hasBanged(pressed, '別の人')).toBe(false)
    expect(hasBanged(pressed, null)).toBe(false)
    expect(beforeBang({ notice: pressed, name: '置いた人', sending: false })).toEqual({ do: 'none' })
    expect('bangAgain' in talkMessages).toBe(false)
  })

  it('名前が無い端末は、名前を入れる画面へ。送っている途中は、何もしない', () => {
    expect(beforeBang({ notice, name: null, sending: false })).toEqual({ do: 'go', to: '/name' })
    expect(beforeBang({ notice, name: '見る人', sending: true })).toEqual({ do: 'none' })
  })
})

describe('返信', () => {
  it('一言が空の時は置かれない。前後の空白は除いて送る', () => {
    expect(beforeReply({ word: '  ', name: '見る人', sending: false })).toEqual({ do: 'show', message: talkMessages.emptyReply })
    expect(beforeReply({ word: ' はい ', name: '見る人', sending: false })).toEqual({ do: 'send', name: '見る人', answer: { word: 'はい' } })
    expect(beforeReply({ word: 'はい', name: null, sending: false })).toEqual({ do: 'go', to: '/name' })
    expect(beforeReply({ word: 'はい', name: '見る人', sending: true })).toEqual({ do: 'none' })
  })

  it('いちばん新しい返信の1行目', () => {
    expect(latestReplyLine(notice)).toBeNull()
    expect(latestReplyLine({ ...notice, answers: [reply(1, '古い'), reply(2, '新しい\n2行目')] })).toBe('新しい')
  })

  it('7版より前の、線だけの返信は、ひろげた所に代わりの語を出し、いちばん新しい返信には使わない', () => {
    expect(replyText(reply(1, ''))).toBe('（線だけの返信）')
    expect(replyText(reply(1, 'はい'))).toBe('はい')
    expect(latestReplyLine({ ...notice, answers: [reply(1, '文の返信'), reply(2, '')] })).toBe('文の返信')
  })

  describe('送る（placeAnswer）', () => {
    afterEach(() => vi.unstubAllGlobals())
    it('一言と名前を送り、断られた時は、理由の語のエラー', async () => {
      const fetch = vi.fn().mockResolvedValueOnce(Response.json({ number: 3, answers: [] }, { status: 201 })).mockResolvedValueOnce(Response.json({ error: 'solved' }, { status: 409 }))
      vi.stubGlobal('fetch', fetch)
      await placeAnswer('a/b', 3, { word: 'a' }, '答える人')
      expect(fetch.mock.calls[0][0]).toBe('/api/places/a%2Fb/notices/3/answers')
      expect(fetch.mock.calls[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ word: 'a' }) })
      await expect(placeAnswer('abc', 1, { word: 'a' }, '人')).rejects.toThrow('solved')
    })
  })
})

describe('読み直した気づきに、この画面で足した分を重ねる', () => {
  const mine = { ...notice, bangs: 2, bangNames: ['私'], answers: [reply(1, '私の返信')] }

  it('古い読み直しでも、足した分は減らない。ほかの人が足した分も出る', () => {
    const updates = remember(new Map(), mine)
    expect(mergeTalk([notice], updates)[0]).toMatchObject({ bangs: 2, bangNames: ['私'], answers: [{ number: 1 }] })
    const newer = { ...notice, bangs: 3, bangNames: ['私', 'ほかの人'], answers: [reply(1, '私の返信'), reply(2, 'ほかの返信')] }
    expect(mergeTalk([newer], updates)[0]).toMatchObject({ bangs: 3, answers: [{ number: 1 }, { number: 2 }] })
  })

  it('返事が追い越して届いても、減らない。解決など、ほかの事は、読んだ物のまま', () => {
    const updates = remember(remember(new Map(), mine), { ...notice, fixed: false })
    expect(mergeTalk([{ ...notice, fixed: true }], updates)[0]).toMatchObject({ fixed: true, bangs: 2, answers: [{ number: 1 }] })
  })
})

describe('カードの見え方', () => {
  const place: Place = {
    id: 'abc123',
    createdAt: '',
    createdBy: '作る人',
    versions: [{ number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/api/places/abc123/versions/1/file', createdAt: '', createdBy: '作る人' }],
    notices: [{ ...notice, answers: [reply(1, '古い返信'), reply(2, '新しい返信')] }],
  }
  const html = renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={place} loading={false} />
    </StaticRouter>,
  ).replaceAll('<!-- -->', '')

  it('「たしかに」と数、「返信」と返信の数、「描く」、「ひろげる」、「取り組む」、「相談」、「解決」、「取り下げる」の順に並ぶ', () => {
    const tools = /data-part="card-tools"[^>]*>([\s\S]*?)<\/li>/.exec(html)?.[1] ?? ''
    expect(tools.replace(/<[^>]*>/g, '')).toBe('たしかに 1返信 2描くひろげる取り組む相談解決取り下げる')
  })

  it('「取り下げる」は、ひろげていなくても、ボタンの並びの終わり（「解決」の後ろ）に出る。確かめは、押すまで出ない', () => {
    const tools = /data-part="card-tools"[^>]*>([\s\S]*?)<\/li>/.exec(html)?.[1] ?? ''
    expect(tools).toMatch(/data-part="card-solve"[\s\S]*data-part="card-withdraw"/)
    expect(html).not.toContain('data-part="card-expanded"')
    expect(html).not.toContain('data-part="card-withdraw-confirm"')
  })

  it('いちばん新しい返信だけが、カードに出る。返信を書く欄は、「返信」を押すまで出ない', () => {
    expect(html).toMatch(/data-part="card-latest-reply"[^>]*>新しい返信</)
    expect(html).not.toContain('古い返信')
    expect(html).not.toContain('data-part="reply-form"')
  })
})

describe('返信の欄の「閉じる」', () => {
  // 返信の欄を開いている時の、作り物の talk（見た目だけを確かめる）
  const talk = { message: () => '', isReplying: () => true, isSending: () => false, draft: () => '書きかけ', write: () => {}, reply: async () => {}, toggleReplying: () => {} } as unknown as CardTalk

  it('欄には、書きかけの一言と、「送信」「閉じる」が出る', () => {
    const html = renderToString(<CardReplyForm notice={notice} talk={talk} />)
    expect(html).toContain('書きかけ')
    expect(html).toMatch(/data-part="reply-send"[^>]*>送信</)
    expect(html).toMatch(/<button type="button"[^>]*data-part="reply-close"[^>]*>閉じる</)
  })
})
