import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { consultNotice, suggestMessages } from '../api/suggestions.ts'
import { ConsultButton, ConsultPanel, consultNote } from './CardConsult.tsx'

// 決まり「くらめちゃんに相談」（画面の側）。相談の欄の中身と、断られた時の文

const panel = (talk: Parameters<typeof ConsultPanel>[0]['talk']) => renderToString(<ConsultPanel talk={talk} onAsk={() => {}} onClose={() => {}} />)

afterEach(() => vi.unstubAllGlobals())

describe('相談の案の「コピー」', () => {
  it('案が出ている間だけ、「コピー」が出る', () => {
    const done = panel({ kind: 'done', ideas: [{ title: '大きくする', body: '大きくしてみてね。' }] })
    expect(done).toMatch(/<button[^>]*data-part="card-consult-copy"[^>]*>コピー<\/button>/)
    for (const talk of [{ kind: 'idle' }, { kind: 'thinking' }, { kind: 'error', message: '断られた' }] as Parameters<typeof ConsultPanel>[0]['talk'][]) expect(panel(talk), talk.kind).not.toContain('card-consult-copy')
  })
})

describe('「相談」のボタンと、相談の欄', () => {
  it('ボタンは「相談」。開いている間は、aria-expanded が true', () => {
    expect(renderToString(<ConsultButton expanded={false} onClick={() => {}} />)).toMatch(/data-part="card-consult"[^>]*aria-expanded="false"|aria-expanded="false"[^>]*data-part="card-consult"/)
    expect(renderToString(<ConsultButton expanded onClick={() => {}} />)).toContain('aria-expanded="true"')
    expect(renderToString(<ConsultButton expanded={false} onClick={() => {}} />)).toContain('aria-label="相談"')
  })

  it('開いた時は、「この気づきの直し方を聞く」と、送る物の文と、「閉じる」が出る（案は、まだ出ない）', () => {
    const html = panel({ kind: 'idle' })
    expect(html).toContain('この気づきの直し方を聞く')
    expect(html).toContain('押すと、画面と、この気づきを、AI（Claude）に送ります。名前は送りません')
    expect(consultNote).toBe('押すと、画面と、この気づきを、AI（Claude）に送ります。名前は送りません')
    expect(html).toMatch(/data-part="card-consult-close"[^>]*>閉じる</)
    expect(html).not.toContain('card-consult-idea')
    expect(html).not.toContain('考えています')
  })

  it('聞いている間は、「くらめちゃんが考えています…」。押せない印が付く', () => {
    const html = panel({ kind: 'thinking' })
    expect(html).toContain('くらめちゃんが考えています…')
    expect(html).toContain('aria-disabled="true"')
  })

  it('答えは、1つごとに題と文。断られた時は、その文だけで、案は出ない', () => {
    const done = panel({ kind: 'done', ideas: [{ title: '大きくする', body: 'ボタンを大きくします。' }, { title: '色を変える', body: '目立つ色にします。' }] })
    expect(done.match(/data-part="card-consult-idea"/g)).toHaveLength(2)
    expect(done).toContain('大きくする')
    expect(done).toContain('目立つ色にします。')
    const error = panel({ kind: 'error', message: suggestMessages.notConfigured })
    expect(error).toContain('この置き場所では、くらめちゃんの提案を使えません')
    expect(error).not.toContain('card-consult-idea')
  })
})

describe('相談を送る（consultNotice）', () => {
  const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', async () => Response.json(body, { status }))

  it('その気づき1つの URL に、本文なしで送る。名前は送らない', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return Response.json({ ideas: [{ title: '題', body: '文' }] })
    })
    expect(await consultNotice('abc 1', 3)).toEqual({ ok: true, ideas: [{ title: '題', body: '文' }] })
    expect(calls[0].url).toBe('/api/places/abc%201/notices/3/consult')
    expect(calls[0].init?.method).toBe('POST')
    expect(calls[0].init?.body).toBeUndefined()
    expect(JSON.stringify(calls[0].init?.headers)).not.toContain('X-Name')
  })

  it('断られた時の文は、仕様書のとおり（鍵が無い・混んでいる・大きすぎる・解決済み・取り下げ済み・失敗）', async () => {
    answer(503, { error: 'suggest_not_configured' })
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: 'この置き場所では、くらめちゃんの提案を使えません' })
    answer(429, { error: 'suggest_busy' })
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: 'くらめちゃんが混んでいます。しばらくしてから、もう一度押してください' })
    answer(413, { error: 'too_large' })
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: suggestMessages.tooLarge })
    answer(409, { error: 'solved' })
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: 'この気づきは、もう解決しています' })
    answer(404, { error: 'not_found' })
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: 'この気づきは、もう取り下げられています' })
    // 場そのものが無い時など、error の無い 404 は、取り下げとは言わない
    answer(404, {})
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: suggestMessages.failed })
    answer(502, { error: 'suggest_failed' })
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: suggestMessages.failed })
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline')
    })
    expect(await consultNotice('a', 1)).toEqual({ ok: false, message: suggestMessages.failed })
  })
})
