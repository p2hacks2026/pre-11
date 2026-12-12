import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { askSuggestions, suggestMessages } from '../api/suggestions.ts'
import type { Place } from '../api/places.ts'
import Kurame, { KurameBubble, type Talk } from './Kurame.tsx'
import { ReviewView } from './ReviewPage.tsx'

// 決まり「くらめちゃんの提案」の画面の側

const bubble = (talk: Talk, onPlace: (word: string) => void = () => {}) => renderToString(<KurameBubble talk={talk} onAsk={() => {}} onClose={() => {}} onPlace={onPlace} />)
const place: Place = { id: 'abc123', createdAt: '', createdBy: '作る人', notices: [], versions: [{ number: 1, kind: 'image', fileName: 'a.png', fileUrl: '/a.png', createdAt: '', createdBy: '作る人' }] }
const review = (shown: Place | null) =>
  renderToString(
    <StaticRouter location="/review/abc123">
      <ReviewView placeId="abc123" place={shown} loading={false} />
    </StaticRouter>,
  )

afterEach(() => vi.unstubAllGlobals())

describe('顔と吹き出し', () => {
  it('場を開いただけでは、顔だけ。吹き出しも提案も出ず、何も送らない', () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    const html = review(place)
    expect(html).toContain('data-part="kurame"')
    expect(html).not.toContain('data-part="kurame-bubble"')
    expect(renderToString(<Kurame placeId="abc123" />)).toContain('aria-expanded="false"')
    expect(fetched).not.toHaveBeenCalled()
  })

  it('右の端からのぞく絵で、読み上げの名前は今までどおり。絵は読み上げない', () => {
    const html = renderToString(<Kurame placeId="abc123" />)
    expect(html).toContain('aria-label="くらめちゃん"')
    expect(html).toMatch(/<img[^>]*guide-peek-480[^>]*alt=""|<img[^>]*alt=""[^>]*guide-peek-480/)
    expect(html).not.toContain('guide-face')
    expect(html).not.toContain('guide-full')
  })

  it('提案の配置中は、顔と立ち絵と吹き出しが置き場所を覆わない', () => {
    const html = renderToString(<Kurame placeId="abc123" placing />)
    expect(html).toMatch(/<button[^>]*data-part="kurame"[^>]*hidden/)
    expect(html).not.toContain('guide-full')
    expect(html).not.toContain('kurame-bubble')
  })

  it('開いてから答えが出るまでと、失敗した時も立ち絵を出して閉じられる', () => {
    const states: Talk[] = [
      { kind: 'idle' },
      { kind: 'thinking' },
      { kind: 'done', suggestions: [{ title: '題', body: '文', basis: '考え方', noticeNumber: null }] },
      { kind: 'error', message: suggestMessages.failed },
    ]
    for (const talk of states) {
      const html = bubble(talk)
      expect(html).toMatch(/<img[^>]*guide-full/)
      expect(html).toContain('data-part="kurame-close"')
      if (talk.kind === 'error') expect(html).toContain(suggestMessages.failed)
    }
  })

  it('無い場には出ない', () => {
    expect(review(null)).not.toContain('data-part="kurame"')
  })

  it('開いた時は、聞くボタンと、送る物の文と、閉じる', () => {
    const html = bubble({ kind: 'idle' })
    expect(html).toContain('この画面の提案を聞く')
    expect(html).toContain('押すと、画面と気づきの一言を、AI（Claude）に送ります。名前は送りません')
    expect(html).toContain('閉じる')
  })

  it('考えている間は、その文が出て、もう一度は押せない', () => {
    const html = bubble({ kind: 'thinking' })
    expect(html).toContain('data-part="kurame-thinking">考え中…</p>')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('data-thinking="true"')
    expect(html).toMatch(/data-part="kurame-ask"[^>]*aria-disabled="true"/)
  })

  it('提案は、題・文・基にした考え方と、気づきに触れた物には番号', () => {
    const html = bubble({
      kind: 'done',
      suggestions: [
        { title: 'ボタンを大きく', body: '指で押せる大きさにします。', basis: 'Apple HIG: 押せる物の大きさ', noticeNumber: 2 },
        { title: '見出しに段を', body: '文字の大きさを分けます。', basis: 'Material Design 3: 文字の段', noticeNumber: null },
      ],
    })
    for (const text of ['ボタンを大きく', '指で押せる大きさにします。', 'Apple HIG: 押せる物の大きさ', '気づき 2 について', 'Material Design 3: 文字の段']) expect(html).toContain(text)
    expect(html.match(/について/g)).toHaveLength(1)
    // 押すたびに聞き直せる
    expect(html).toMatch(/data-part="kurame-ask"[^>]*aria-disabled="false"/)
  })

  it('「電球にする」は、気づきに触れていない提案にだけ、1つごとに出る', () => {
    const html = bubble({
      kind: 'done',
      suggestions: [
        { title: '触れた提案', body: '文だよ。', basis: '考え方', noticeNumber: 2 },
        { title: '触れていない提案1', body: '文だよ。', basis: '考え方', noticeNumber: null },
        { title: '触れていない提案2', body: '文だよ。', basis: '考え方', noticeNumber: null },
      ],
    })
    expect(html.match(/data-part="kurame-place"/g)).toHaveLength(2)
    expect(html.match(/>電球にする</g)).toHaveLength(2)
    // 触れた提案（先に出る1つ目）の欄には、出ない
    const first = html.slice(html.indexOf('触れた提案'), html.indexOf('触れていない提案1'))
    expect(first).not.toContain('kurame-place')
  })

  it('「電球にする」は、聞く前・考え中・断られた時には出ない。置く側（onPlace）が無い時も出ない', () => {
    for (const talk of [{ kind: 'idle' }, { kind: 'thinking' }, { kind: 'error', message: '断られた' }] as Talk[]) expect(bubble(talk), talk.kind).not.toContain('kurame-place')
    expect(renderToString(<KurameBubble talk={{ kind: 'done', suggestions: [{ title: '題', body: '文だよ。', basis: '考え方', noticeNumber: null }] }} onAsk={() => {}} onClose={() => {}} />)).not.toContain('kurame-place')
  })

  it('「コピー」は、提案が出ている間だけ出る（聞く前・考え中・断られた時は、出ない）', () => {
    const done = bubble({ kind: 'done', suggestions: [{ title: '題', body: '文だよ。', basis: '考え方', noticeNumber: null }] })
    expect(done).toMatch(/<button[^>]*data-part="kurame-copy"[^>]*>コピー<\/button>/)
    expect(done).toMatch(/role="status"[^>]*data-part="kurame-copy-message"/)
    for (const talk of [{ kind: 'idle' }, { kind: 'thinking' }, { kind: 'error', message: '断られた' }] as Talk[]) expect(bubble(talk), talk.kind).not.toContain('kurame-copy')
  })
})

describe('聞く', () => {
  const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status })))

  it('名前などは送らず、POST するだけ', async () => {
    answer(200, { suggestions: [{ title: 't', body: 'b', basis: 'k', noticeNumber: null }] })
    expect(await askSuggestions('abc123')).toMatchObject({ ok: true })
    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(url).toBe('/api/places/abc123/suggestions')
    expect(init).toMatchObject({ method: 'POST' })
    expect(init?.body).toBeUndefined()
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' })
  })

  it.each([
    [503, 'suggest_not_configured', suggestMessages.notConfigured],
    [429, 'suggest_busy', suggestMessages.busy],
    [413, 'too_large', suggestMessages.tooLarge],
    [502, 'suggest_failed', suggestMessages.failed],
    [500, 'failed', suggestMessages.failed],
    [503, 'other', suggestMessages.failed],
  ])('%i %s の時の文', async (status, error, message) => {
    answer(status, { error })
    expect(await askSuggestions('abc123')).toEqual({ ok: false, message })
  })

  it('つながらない時も、同じ文', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))))
    expect(await askSuggestions('abc123')).toEqual({ ok: false, message: suggestMessages.failed })
  })
})
