import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Layout } from '../shared/layout.ts'
import type { ConsultData } from '../shared/suggestions.ts'
import { handle } from './index.ts'
import { readIdeas } from './suggestions.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「くらめちゃんに相談」の、Worker の側。Claude を呼ぶ所は、fetch を偽物にして、送った物そのものを見る（本物の API は呼ばない）

const htmlFile = new TextEncoder().encode('<!doctype html><button>送る</button>')
const layout: Layout = { width: 375, height: 1000, parts: [{ tag: 'h1', text: '会員登録', x: 0, y: 0, w: 375, h: 50 }, { tag: 'button', text: '申し込む', x: 75, y: 100, w: 150, h: 100 }] }

function upload(headers: Record<string, string> = {}) {
  const head = new TextEncoder().encode(JSON.stringify(layout))
  const body = new Uint8Array([...head, ...htmlFile])
  return new Request('https://secret-host.test/api/places', {
    method: 'POST',
    body: body as BodyInit,
    headers: {
      'Content-Type': 'text/html',
      'Content-Length': String(body.byteLength),
      'X-File-Name': 'himitsu-file.html',
      'X-Name': encodeURIComponent('作る人ABC'),
      'X-Html-Width': 'phone',
      'X-Layout-Length': String(head.byteLength),
      ...headers,
    },
  })
}

function send(env: Env, path: string, method: string, value: unknown, name: string) {
  const text = JSON.stringify(value)
  return handle(new Request(`https://secret-host.test${path}`, { method, body: text, headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) } }), env)
}

async function makePlace({ key = 'test-key' as string | null, headers = {} as Record<string, string> } = {}) {
  const made = fakeEnv()
  const env = { ...made.env, ...(key ? { ANTHROPIC_API_KEY: key } : {}) } as Env
  const response = await handle(upload(headers), env)
  expect(response.status).toBe(201)
  const { placeId } = (await response.json()) as { placeId: string }
  return { ...made, env, placeId }
}

async function put(env: Env, placeId: string, x: number, y: number, word: string) {
  const lines = [{ color: '#e53935', width: 2, points: [[x, y], [x, y]] }]
  expect((await send(env, `/api/places/${placeId}/notices`, 'POST', { lines, word }, '置く人DEF')).status).toBe(201)
}

type Sent = { url: string; body: Record<string, unknown> }

/** Claude の返事の偽物。送られた物を、返す配列に足す */
function fakeClaude(reply: { ideas?: unknown; text?: string; status?: number } = {}) {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    if (reply.status) return Response.json({ type: 'error', error: { type: 'api_error', message: 'no' } }, { status: reply.status })
    return Response.json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [{ type: 'text', text: reply.text ?? JSON.stringify({ ideas: reply.ideas ?? [{ title: '大きくする', body: 'ボタンを大きくします。' }] }) }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    })
  })
  return sent
}

const consult = (env: Env, placeId: string, number: number, { ip = '192.0.2.1', json = true } = {}) =>
  handle(
    new Request(`https://secret-host.test/api/places/${placeId}/notices/${number}/consult`, {
      method: 'POST',
      headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), 'X-Name': encodeURIComponent('押す人GHI'), 'CF-Connecting-Ip': ip },
    }),
    env,
  )
const suggest = (env: Env, placeId: string, ip = '192.0.2.1') =>
  handle(new Request(`https://secret-host.test/api/places/${placeId}/suggestions`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-Ip': ip } }), env)

const text = (sent: Sent) => (sent.body.messages as { content: { text?: string }[] }[])[0].content.map((block) => block.text ?? '').join('\n')

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('送る物', () => {
  it('画面と、相談した気づき1つだけ。ほかの気づき・名前・合言葉・URL・Discord・ミニメモ・ファイル名・出どころは入らない', async () => {
    const hook = 'https://discord.com/api/webhooks/123456/himitsu-token'
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }))
    const { env, placeId, DB } = await makePlace({ headers: { 'X-Discord-Webhook': hook } })
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    await put(env, placeId, 90, 90, 'ほかの気づきの一言')
    expect((await send(env, `/api/places/${placeId}/notices/1/answers`, 'POST', { word: 'そう思う' }, '返す人JKL')).status).toBe(201)
    expect((await send(env, `/api/places/${placeId}/notices/2/answers`, 'POST', { word: 'ほかの返信' }, '返す人STU')).status).toBe(201)
    const memo = [{ color: '#123456', width: 4, points: [[11, 22], [33, 44]] }]
    expect((await send(env, `/api/places/${placeId}/notices/1/memo`, 'POST', { lines: memo }, '描く人PQR')).status).toBe(200)
    DB.run("UPDATE versions SET github_repo = 'owner/himitsu-repo', github_branch = 'himitsu-branch', github_path = 'himitsu/path.html'")
    const password = (DB.rows('SELECT password FROM places') as { password: string }[])[0].password

    const sent = fakeClaude()
    const response = await consult(env, placeId, 1)
    expect(response.status).toBe(200)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toContain('anthropic')
    const everything = JSON.stringify(sent[0].body)
    for (const secret of ['作る人ABC', '置く人DEF', '押す人GHI', '返す人JKL', '返す人STU', '描く人PQR', password, placeId, 'secret-host', 'discord', 'himitsu', '#123456', 'ほかの気づきの一言', 'ほかの返信']) {
      expect(everything).not.toContain(secret)
    }
    const body = text(sent[0])
    expect(body).toContain('相談された気づき（この1つだけ）')
    expect(body).toContain('出る幅は 375px')
    expect(body).toContain('h1 "会員登録"')
    expect(body).toContain('気づき 1: "ボタンが小さい"（左40% 上15%）')
    expect(body).toContain('返信: "そう思う"')
    expect(body).toContain('結び付いた部品: button "申し込む"')
    expect(body.match(/^気づき \d+:/gm)).toHaveLength(1)
    expect(sent[0].body.system).toContain('気づき1つ')
  })

  it('頼みの文は、body を、くらめちゃんの口調（です・ます調にしない）で書くよう頼み、題は、そのままにするよう頼む', async () => {
    const { env, placeId } = await makePlace()
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    const sent = fakeClaude()
    await consult(env, placeId, 1)
    const system = String(sent[0].body.system)
    expect(system).toContain('くらめちゃんが話している口調')
    expect(system).toContain('です・ます調にしません')
    expect(system).toContain('title（題）は、くだけた口調にしない、ふつうの書き方')
  })
})

describe('返す物', () => {
  it('直し方の案を、題と文で、3つまで返す。残さない（履歴にも、Discord にも出ない）', async () => {
    const hook = 'https://discord.com/api/webhooks/123456/himitsu-token'
    const { env, placeId, DB } = await makePlace({ headers: { 'X-Discord-Webhook': hook } })
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    const before = { history: DB.rows('SELECT * FROM history'), notices: DB.rows('SELECT * FROM notices'), requests: (DB.rows('SELECT * FROM suggestion_requests') as unknown[]).length }
    const sent = fakeClaude({ ideas: [1, 2, 3, 4].map((at) => ({ title: `案${at}`, body: `文${at}。` })) })
    const response = await consult(env, placeId, 1)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(((await response.json()) as ConsultData).ideas).toEqual([1, 2, 3].map((at) => ({ title: `案${at}`, body: `文${at}。` })))
    // Claude 以外には、何も送らない
    expect(sent.every((one) => one.url.includes('anthropic'))).toBe(true)
    expect(DB.rows('SELECT * FROM history')).toEqual(before.history)
    expect(DB.rows('SELECT * FROM notices')).toEqual(before.notices)
    // 数えるのは、回数の 1 行だけ
    expect((DB.rows('SELECT * FROM suggestion_requests') as unknown[]).length).toBe(before.requests + 1)
  })

  it('決めた形でない返事・空の案・通信の失敗は、502 と suggest_failed（案は出さない）', async () => {
    const { env, placeId } = await makePlace()
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    for (const reply of [{ text: 'これは JSON ではありません' }, { ideas: [] }, { ideas: [{ title: '', body: '文' }] }, { status: 500 }]) {
      fakeClaude(reply)
      const response = await consult(env, placeId, 1, { ip: `192.0.2.${Math.floor(Math.random() * 200) + 1}` })
      expect(response.status).toBe(502)
      expect(await response.json()).toEqual({ error: 'suggest_failed' })
    }
  })

  it('readIdeas: 題か文が空の案は外し、3つまで', () => {
    expect(readIdeas(JSON.stringify({ ideas: [{ title: ' 題 ', body: ' 文 ' }, { title: '題だけ' }, null, { title: 'a', body: 'b' }, { title: 'c', body: 'd' }, { title: 'e', body: 'f' }] }))).toEqual([
      { title: '題', body: '文' },
      { title: 'a', body: 'b' },
      { title: 'c', body: 'd' },
    ])
    expect(readIdeas('{}')).toBeNull()
    expect(readIdeas('x')).toBeNull()
  })
})

describe('画像の版と、地図の無い版（提案と同じ送り方）', () => {
  const imageUpload = (image: Uint8Array) =>
    new Request('https://secret-host.test/api/places', { method: 'POST', body: image as BodyInit, headers: { 'Content-Type': 'image/png', 'Content-Length': String(image.byteLength), 'X-File-Name': 'himitsu-file.png', 'X-Name': encodeURIComponent('作る人ABC') } })
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])

  it('画像の版は、画像そのものと、その気づき1つ。5MB を超える画像は、413 と too_large で、AI を呼ばず、回数も数えない', async () => {
    const made = fakeEnv()
    const env = { ...made.env, ANTHROPIC_API_KEY: 'test-key' } as Env
    const { placeId } = (await (await handle(imageUpload(png), env)).json()) as { placeId: string }
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    await put(env, placeId, 90, 90, 'ほかの気づき')
    const sent = fakeClaude()
    expect((await consult(env, placeId, 1)).status).toBe(200)
    const content = (sent[0].body.messages as { content: { type: string; text?: string }[] }[])[0].content
    expect(content[0].type).toBe('image')
    expect(content[1].text).toContain('気づき 1: "ボタンが小さい"')
    expect(content[1].text).not.toContain('ほかの気づき')

    const big = new Uint8Array(5 * 1024 * 1024 + 1)
    big.set(png)
    made.DB.run("UPDATE versions SET size = 1")
    const filesKey = (made.DB.rows('SELECT file_key FROM versions') as { file_key: string }[])[0].file_key
    await env.FILES.put(filesKey, big)
    const before = (made.DB.rows('SELECT * FROM suggestion_requests') as unknown[]).length
    const calls = fakeClaude()
    const response = await consult(env, placeId, 1)
    expect(response.status).toBe(413)
    expect(calls).toHaveLength(0)
    expect((made.DB.rows('SELECT * FROM suggestion_requests') as unknown[]).length).toBe(before)
  })

  it('地図の無い HTML の版は、画面を送らず、その気づきだけ', async () => {
    const { env, placeId, DB } = await makePlace()
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    DB.run('UPDATE versions SET layout = NULL')
    const sent = fakeClaude()
    expect((await consult(env, placeId, 1)).status).toBe(200)
    const body = text(sent[0])
    expect(body).toContain('画面は、送られていません')
    expect(body).toContain('ボタンが小さい')
  })
})

describe('断る時', () => {
  it('鍵が無い置き場所は、503 と suggest_not_configured。Claude は呼ばない', async () => {
    const { env, placeId } = await makePlace({ key: null })
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    const sent = fakeClaude()
    const response = await consult(env, placeId, 1)
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: 'suggest_not_configured' })
    expect(sent).toHaveLength(0)
  })

  it('解決した気づきは 409 と solved、取り下げた気づきと、無い気づきは 404 と not_found。Claude は呼ばず、回数も数えない', async () => {
    const { env, placeId, DB } = await makePlace()
    for (const word of ['一つ目', '二つ目', '三つ目']) await put(env, placeId, 40, 15, word)
    DB.run('UPDATE notices SET lit = 1 WHERE number = 2')
    DB.run("UPDATE notices SET withdrawn_by = 'だれか' WHERE number = 3")
    const sent = fakeClaude()
    expect((await consult(env, placeId, 2)).status).toBe(409)
    expect(await (await consult(env, placeId, 2)).json()).toEqual({ error: 'solved' })
    expect((await consult(env, placeId, 3)).status).toBe(404)
    expect((await consult(env, placeId, 9)).status).toBe(404)
    expect(await (await consult(env, placeId, 3)).json()).toEqual({ error: 'not_found' })
    expect(sent).toHaveLength(0)
    expect(DB.rows('SELECT * FROM suggestion_requests')).toHaveLength(0)
  })

  it('Content-Type: application/json が無い時は、400 と bad_request（ほかのサイトから呼べないように）', async () => {
    const { env, placeId } = await makePlace()
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    const sent = fakeClaude()
    expect((await consult(env, placeId, 1, { json: false })).status).toBe(400)
    expect(sent).toHaveLength(0)
  })

  it('回数の上限は、提案と合わせて数える（端末ごとに 1 時間 10 回）', async () => {
    const { env, placeId } = await makePlace()
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    fakeClaude({ ideas: [{ title: '題', body: '文' }] })
    // 提案を 6 回、相談を 4 回で、10 回
    vi.stubGlobal('fetch', async () =>
      Response.json({ id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'text', text: JSON.stringify({ suggestions: [{ title: '題', body: '文', guideline: 'Apple HIG', idea: 'a', noticeNumber: null }], ideas: [{ title: '題', body: '文' }] }) }], stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }),
    )
    for (let at = 0; at < 6; at++) expect((await suggest(env, placeId)).status).toBe(200)
    for (let at = 0; at < 4; at++) expect((await consult(env, placeId, 1)).status).toBe(200)
    const response = await consult(env, placeId, 1)
    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({ error: 'suggest_busy' })
    // 別の端末は、まだ聞ける
    expect((await consult(env, placeId, 1, { ip: '192.0.2.77' })).status).toBe(200)
  })
})
