import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Notice, type Place, placeAnswer } from '../api/places.ts'
import { beforeBang, beforeReply, hasBanged, latestReplyLine, mergeTalk, openLabel, remember, replyText, talkMessages } from './card-talk.ts'
import { CardReplyForm, CardTalkBody } from './CardTalk.tsx'
import { ReviewView } from './ReviewPage.tsx'
import type { CardTalk } from './use-card-talk.ts'

// 決まり「「たしかに」」「返信」「返信をひらく」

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
  it('置いた人も押せる。押した名前でだけ、2回目は取り消しを送る', () => {
    expect(beforeBang({ notice, name: '置いた人', sending: false })).toEqual({ do: 'send', name: '置いた人', remove: false })
    const pressed = { ...notice, bangs: 2, bangNames: ['置いた人'] }
    expect(hasBanged(pressed, '置いた人')).toBe(true)
    expect(hasBanged(pressed, '別の人')).toBe(false)
    expect(hasBanged(pressed, null)).toBe(false)
    expect(beforeBang({ notice: pressed, name: '置いた人', sending: false })).toEqual({ do: 'send', name: '置いた人', remove: true })
    expect(beforeBang({ notice: pressed, name: '別の人', sending: false })).toEqual({ do: 'send', name: '別の人', remove: false })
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
    const updates = remember(new Map(), mine, 10)
    expect(mergeTalk([notice], updates, 9)[0]).toMatchObject({ bangs: 2, bangNames: ['私'], answers: [{ number: 1 }] })
    const newer = { ...notice, bangs: 3, bangNames: ['私', 'ほかの人'], answers: [reply(1, '私の返信'), reply(2, 'ほかの返信')] }
    expect(mergeTalk([newer], updates, 11)[0]).toMatchObject({ bangs: 3, answers: [{ number: 1 }, { number: 2 }] })
  })

  it('取り消しの後に古い返信や読み直しが届いても復活せず、次の読み直しは他の人の取り消しも反映する', () => {
    const both = { ...mine, bangs: 3, bangNames: ['私', 'ほかの人'], lit: true }
    const removed = { ...both, bangs: 2, bangNames: ['ほかの人'] }
    const updates = remember(remember(remember(new Map(), both, 10), removed, 20), both)
    expect(mergeTalk([both], updates, 15)[0]).toEqual(removed)
    expect(mergeTalk([notice], updates, 21)[0]).toMatchObject({ bangs: 1, bangNames: [], lit: false, answers: [{ number: 1 }] })
    expect(mergeTalk([both], remember(updates, notice, 30), 25)[0]).toMatchObject({ bangs: 1, bangNames: [], lit: false })
  })

  it('返事が追い越して届いても、減らない。解決など、ほかの事は、読んだ物のまま', () => {
    const updates = remember(remember(new Map(), mine, 10), { ...notice, fixed: false })
    expect(mergeTalk([{ ...notice, fixed: true }], updates, null)[0]).toMatchObject({ fixed: true, bangs: 2, answers: [{ number: 1 }] })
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

  it('ボタンは 2 段の帯。上は「たしかに」と数、「返信」と返信の数、「描く」、「ひろげる」。下は「取り組む」、「相談」、「解決」、「取り下げる」。しまってある（hidden）。置いたばかりの「たしかに」は 0', () => {
    const tools = /data-part="card-tools"[^>]*>([\s\S]*?)<\/li>/.exec(html)?.[1] ?? ''
    const top = /data-part="card-tools-top"[^>]*>([\s\S]*?)<div class="[^"]*" data-part="card-tools-bottom"/.exec(tools)?.[1] ?? ''
    const bottom = /data-part="card-tools-bottom"[^>]*>([\s\S]*)$/.exec(tools)?.[1] ?? ''
    expect(top.replace(/<[^>]*>/g, '')).toBe('たしかに0へんしん2かくひろげる')
    expect(bottom.replace(/<[^>]*>/g, '')).toBe('とりくむそうだんかいけつとりさげる')
    expect(tools).toMatch(/data-part="card-tools-bottom" hidden=""/)
  })

  it('読み上げの名前は、今までどおり（絵とひらがなは aria-hidden）。「ひろげる」は、下の段が出ているかも伝える', () => {
    const tools = /data-part="card-tools"[^>]*>([\s\S]*?)<\/li>/.exec(html)?.[1] ?? ''
    const buttons = tools.match(/<button[\s\S]*?<\/button>/g) ?? []
    expect(buttons.map((one) => /aria-label="([^"]*)"/.exec(one)?.[1])).toEqual(['たしかに 0', '返信 2', '描く', 'ひろげる', '取り組む', '相談', '解決', '取り下げる'])
    for (const one of buttons) {
      expect(one).toMatch(/<span class="[^"]*" aria-hidden="true">[^<]+<\/span><span class="[^"]*" aria-hidden="true">/)
    }
    const more = buttons.find((one) => one.includes('data-part="card-more"')) ?? ''
    expect(more).toContain('aria-expanded="false"')
    expect(more).toContain('data-icon="more"')
    expect(buttons.map((one) => /data-icon="([\w-]+)"/.exec(one)?.[1])).toEqual(['bulb-off', 'reply', 'draw', 'more', 'work', 'consult', 'bulb-on', 'withdraw'])
  })

  it('「たしかに」の数は、押した人の数（/api/ の数から、置いた人の分を引く）', () => {
    const shown = (bangs: number) =>
      renderToString(
        <StaticRouter location="/review/abc123">
          <ReviewView placeId="abc123" place={{ ...place, notices: [{ ...notice, bangs, answers: [] }] }} loading={false} />
        </StaticRouter>,
      ).replaceAll('<!-- -->', '')
    expect(shown(1)).toMatch(/data-part="card-bang-count">0</)
    expect(shown(2)).toMatch(/data-part="card-bang-count">1</)
    expect(shown(3)).toMatch(/data-part="card-bang-count">2</)
  })

  it('帯の「ひろげる」は、下の段を出すだけ（返信の全部は出さない）。返信が2つなので、カードの中に「ほか 1 件の返信を表示」が別に出る', () => {
    const tools = /data-part="card-tools"[^>]*>([\s\S]*?)<\/li>/.exec(html)?.[1] ?? ''
    expect(tools).toContain('data-part="card-more"')
    expect(tools).not.toContain('とじる')
    expect(tools).not.toContain('card-open')
    expect(html).not.toContain('data-part="card-expanded"')
    expect(html).toMatch(/<button type="button"[^>]*data-part="card-open" aria-expanded="false"[^>]*>ほか 1 件の返信を表示</)
  })

  it('返信が1つで絵が無くても全文を開ける', () => {
    const one: Place = { ...place, notices: [{ ...notice, answers: [reply(1, '1つだけ')] }] }
    const page = renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={one} loading={false} />
      </StaticRouter>,
    )
    expect(page).toContain('data-part="card-latest-reply"')
    expect(page).toContain('data-part="card-open"')
    expect(page).toContain('返信を表示')
  })

  it('「取り下げる」は、下の段の終わり（「解決」の後ろ）に出る。確かめは、押すまで出ない', () => {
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

describe('返信をひらく（決まり「返信をひらく」）', () => {
  const sketch: Notice['lines'] = [{ color: '#212121', width: 3, points: [[10, 10], [60, 60]] }]
  const on = (expanded: boolean) => ({ updates: new Map(), isExpanded: () => expanded, toggleExpanded: () => {} }) as unknown as CardTalk
  const body = (n: Notice, expanded: boolean) => renderToString(<CardTalkBody notice={n} talk={on(expanded)} />).replaceAll('<!-- -->', '')
  const withReplies = (count: number, extra: Partial<Notice> = {}): Notice => ({ ...notice, answers: Array.from({ length: count }, (_, i) => reply(i + 1, `返信${i + 1}`)), ...extra })

  it('返信が2つ以上: 「ほか N 件の返信を表示」（N は返信の数 − 1）', () => {
    expect(openLabel(withReplies(3), false)).toBe('ほか 2 件の返信を表示')
    expect(openLabel(withReplies(2), false)).toBe('ほか 1 件の返信を表示')
    expect(openLabel(withReplies(2, { sketch }), false)).toBe('ほか 1 件の返信を表示')
  })

  it('返信が1つ以下で、ミニメモの絵がある: 「ミニメモの絵を表示」', () => {
    expect(openLabel(withReplies(0, { sketch }), false)).toBe('ミニメモの絵を表示')
    expect(openLabel(withReplies(1, { sketch }), false)).toBe('ミニメモの絵を表示')
  })

  it('1件でも名前と改行を含む全文を読める。返信も絵も無い時だけボタンを隠す', () => {
    const one = { ...notice, answers: [reply(1, '1行目\n2行目')] }
    expect(openLabel(one, false)).toBe('返信を表示')
    expect(openLabel(one, true)).toBe('たたむ')
    expect(body(one, true)).toContain('人1')
    expect(body(one, true)).toContain('1行目\n2行目')
    expect(openLabel(withReplies(0), false)).toBeNull()
    expect(body(withReplies(0), true)).toBe('')
    expect(body(withReplies(0), false)).toBe('')
  })

  it('ひろげる前: いちばん新しい返信の1行目と、押せるボタン。全部の返信は出ない', () => {
    const html = body(withReplies(3), false)
    expect(html).toMatch(/data-part="card-latest-reply"[^>]*>返信3</)
    expect(html).toMatch(/<button type="button"[^>]*data-part="card-open" aria-expanded="false"[^>]*>ほか 2 件の返信を表示</)
    expect(html).not.toContain('data-part="card-expanded"')
    expect(html).not.toContain('返信1')
  })

  it('ひろげた後: ミニメモの絵（ある時）と、全部の返信が古い順に名前つきで出て、ボタンは「たたむ」', () => {
    const html = body(withReplies(3, { sketch }), true)
    expect(html).toContain('data-part="card-expanded"')
    expect(html).toContain('ミニメモの絵')
    expect(html.indexOf('返信1')).toBeLessThan(html.indexOf('返信2'))
    expect(html.indexOf('返信2')).toBeLessThan(html.indexOf('返信3'))
    expect(html).toMatch(/data-part="card-reply-author"[^>]*>人1</)
    expect(html).toMatch(/<button type="button"[^>]*data-part="card-open" aria-expanded="true"[^>]*>たたむ</)
    expect(html).not.toContain('data-part="card-latest-reply"')
  })

  it('返信が無く、絵だけの時も、ひろげると絵が出る', () => {
    expect(body(withReplies(0, { sketch }), false)).toMatch(/data-part="card-open"[^>]*>ミニメモの絵を表示</)
    const html = body(withReplies(0, { sketch }), true)
    expect(html).toContain('ミニメモの絵')
    expect(html).toContain('>たたむ<')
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
