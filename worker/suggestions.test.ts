import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Layout } from '../shared/layout.ts'
import type { SuggestionsData } from '../shared/suggestions.ts'
import { handle } from './index.ts'
import { MAX_IMAGE_BYTES, MAX_SENT_NOTICES, MAX_SENT_PARTS, MAX_SENT_REPLIES, readSuggestions } from './suggestions.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「くらめちゃんの提案」の、Worker の側。Claude を呼ぶ所は、fetch を偽物にして、送った物そのものを見る

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const htmlFile = new TextEncoder().encode('<!doctype html><button>送る</button>')
const layout: Layout = { width: 375, height: 1000, parts: [{ tag: 'h1', text: '会員登録', x: 0, y: 0, w: 375, h: 50 }, { tag: 'button', text: '申し込む', x: 75, y: 100, w: 150, h: 100 }] }

function upload(path: string, map: Layout | null, image: Uint8Array, headers: Record<string, string> = {}) {
  const head = map ? new TextEncoder().encode(JSON.stringify(map)) : null
  const body = head ? new Uint8Array([...head, ...htmlFile]) : image
  return new Request(`https://secret-host.test${path}`, {
    method: 'POST',
    body: body as BodyInit,
    headers: {
      'Content-Type': head ? 'text/html' : 'image/png',
      'Content-Length': String(body.byteLength),
      'X-File-Name': head ? 'himitsu-file.html' : 'himitsu-file.png',
      'X-Name': encodeURIComponent('作る人ABC'),
      ...(head ? { 'X-Html-Width': 'phone', 'X-Layout-Length': String(head.byteLength) } : {}),
      ...headers,
    },
  })
}

function send(env: Env, path: string, method: string, value: unknown, name: string) {
  const text = JSON.stringify(value)
  return handle(
    new Request(`https://secret-host.test${path}`, {
      method,
      body: text,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) },
    }),
    env,
  )
}

async function makePlace(map: Layout | null = layout, { image = png, key = 'test-key' as string | null, headers = {} as Record<string, string> } = {}) {
  const made = fakeEnv()
  const env = { ...made.env, ...(key ? { ANTHROPIC_API_KEY: key } : {}) } as Env
  const response = await handle(upload('/api/places', map, image, headers), env)
  expect(response.status).toBe(201)
  const { placeId } = (await response.json()) as { placeId: string }
  return { ...made, env, placeId }
}

async function put(env: Env, placeId: string, x: number, y: number, word: string) {
  const lines = [{ color: '#e53935', width: 2, points: [[x, y], [x, y]] }]
  expect((await send(env, `/api/places/${placeId}/notices`, 'POST', { lines, word }, '置く人DEF')).status).toBe(201)
}

const answer = (title: string, noticeNumber: number | null) => ({ title, body: '直しましょう。大きくします。', guideline: 'Apple HIG', idea: '押せる物の大きさ', noticeNumber })

type Sent = { url: string; headers: Headers; body: Record<string, unknown> }

/** Claude の返事の偽物。送られた物を、返す配列に足す */
function fakeClaude(reply: { suggestions?: unknown; stopReason?: string; status?: number; text?: string } = {}) {
  const sent: Sent[] = []
  vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) })
    if (reply.status) return Response.json({ type: 'error', error: { type: 'api_error', message: 'no' } }, { status: reply.status })
    return Response.json({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [{ type: 'text', text: reply.text ?? JSON.stringify({ suggestions: reply.suggestions ?? [answer('題', null)] }) }],
      stop_reason: reply.stopReason ?? 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    })
  })
  return sent
}

const ask = (env: Env, placeId: string, ip = '192.0.2.1') =>
  handle(new Request(`https://secret-host.test/api/places/${placeId}/suggestions`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Name': encodeURIComponent('押す人GHI'), 'CF-Connecting-IP': ip } }), env)

const content = (sent: Sent) => (sent.body.messages as { content: { type: string; text?: string; source?: { media_type: string; data: string } }[] }[])[0].content

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('送る物', () => {
  it('HTML の版は、部品の地図と、解決していない気づきの一言・返信・位置・部品。名前や合言葉などは入らない', async () => {
    const hook = 'https://discord.com/api/webhooks/123456/himitsu-token'
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }))
    const { env, placeId, DB } = await makePlace(layout, { headers: { 'X-Discord-Webhook': hook } })
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    await put(env, placeId, 90, 90, '解決する方の一言')
    expect((await send(env, `/api/places/${placeId}/notices/1/answers`, 'POST', { word: 'そう思う' }, '返す人JKL')).status).toBe(201)
    expect((await send(env, `/api/places/${placeId}/notices/1/work`, 'PUT', { working: true }, '取り組む人MNO')).status).toBe(200)
    const memo = [{ color: '#123456', width: 4, points: [[11, 22], [33, 44]] }]
    expect((await send(env, `/api/places/${placeId}/notices/1/memo`, 'POST', { lines: memo }, '描く人PQR')).status).toBe(200)
    DB.run("UPDATE notices SET lit = 1 WHERE number = 2")
    DB.run("UPDATE versions SET github_repo = 'owner/himitsu-repo', github_branch = 'himitsu-branch', github_path = 'himitsu/path.html'")
    const password = (DB.rows('SELECT password FROM places') as { password: string }[])[0].password

    const sent = fakeClaude()
    expect((await ask(env, placeId)).status).toBe(200)
    expect(sent).toHaveLength(1)
    const everything = JSON.stringify(sent[0].body)
    for (const secret of ['作る人ABC', '置く人DEF', '押す人GHI', '返す人JKL', '取り組む人MNO', '描く人PQR', password, placeId, 'secret-host', 'discord', 'himitsu', '#123456', '解決する方の一言']) {
      expect(everything).not.toContain(secret)
    }
    const text = content(sent[0])[0].text ?? ''
    expect(text).toContain('出る幅は 375px')
    expect(text).toContain('h1 "会員登録" 左0% 上0% 幅100% 高さ5%')
    expect(text).toContain('気づき 1: "ボタンが小さい"（左40% 上15%）')
    expect(text).toContain('返信: "そう思う"')
    expect(text).toContain('結び付いた部品: button "申し込む" 左20% 上10% 幅40% 高さ10%')
  })

  it('頼みの文は、body を、くらめちゃんの口調（くだけた言い方。です・ます調にしない）で書くよう頼み、題と、基にした考え方の名前は、そのままにするよう頼む', async () => {
    const { env, placeId } = await makePlace()
    const sent = fakeClaude()
    await ask(env, placeId)
    const system = String(sent[0].body.system)
    expect(system).toContain('くらめちゃんが話している口調')
    expect(system).toContain('です・ます調にしません')
    expect(system).toMatch(/〜かな.*〜だよ.*〜してみてね/)
    expect(system).toContain('title（題）と、guideline と idea（基にした考え方の名前）は、くだけた口調にしない、ふつうの書き方')
  })

  it('既定のモデルと、低い effort と、決まった形を指定する。断られた時の代わりも頼む', async () => {
    const { env, placeId } = await makePlace()
    const sent = fakeClaude()
    await ask(env, placeId)
    expect(sent[0].body).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'low', format: { type: 'json_schema' } }, fallbacks: 'default' })
    expect(sent[0].headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    // この SDK は、鍵を Authorization の頭で送る
    expect(sent[0].headers.get('authorization')).toBe('Bearer test-key')
    expect(sent[0].body).not.toHaveProperty('thinking')
  })

  it('ANTHROPIC_MODEL で替えられる。ほかのモデルには、代わりを頼まない', async () => {
    const { env, placeId } = await makePlace()
    const sent = fakeClaude()
    await ask({ ...env, ANTHROPIC_MODEL: 'claude-sonnet-5-5' } as Env, placeId)
    expect(sent[0].body).toMatchObject({ model: 'claude-sonnet-5-5' })
    expect(sent[0].body).not.toHaveProperty('fallbacks')
  })

  it('画像の版は、画像そのもの', async () => {
    const { env, placeId } = await makePlace(null)
    const sent = fakeClaude()
    expect((await ask(env, placeId)).status).toBe(200)
    expect(content(sent[0])[0]).toMatchObject({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: btoa(String.fromCharCode(...png)) } })
    expect(content(sent[0])[1].text).toContain('解決していない気づきは、ありません')
  })

  it('地図の無い HTML の版は、画面を送らず、気づきだけ', async () => {
    const { env, placeId, DB } = await makePlace()
    await put(env, placeId, 40, 15, 'ボタンが小さい')
    DB.run('UPDATE versions SET layout = NULL')
    const sent = fakeClaude()
    await ask(env, placeId)
    expect(content(sent[0])).toHaveLength(1)
    expect(content(sent[0])[0].text).toContain('画面は、送られていません')
    expect(content(sent[0])[0].text).not.toContain('会員登録')
    expect(content(sent[0])[0].text).toContain('ボタンが小さい')
  })

  it('部品が多い画面は、決めた数まで', async () => {
    const many = Array.from({ length: MAX_SENT_PARTS + 20 }, (_, at) => ({ tag: 'p', text: `行${at}`, x: 0, y: at, w: 10, h: 1 }))
    const { env, placeId } = await makePlace({ width: 375, height: 1000, parts: many })
    const sent = fakeClaude()
    await ask(env, placeId)
    expect(content(sent[0])[0].text?.match(/^- p /gm)).toHaveLength(MAX_SENT_PARTS)
    expect(content(sent[0])[0].text).toContain('後ろの 20 個は省いています')
  })

  it('気づきと返信が多い時は、新しい方を決めた数まで', async () => {
    const { env, placeId, DB } = await makePlace()
    for (let number = 1; number <= MAX_SENT_NOTICES + 2; number++) {
      DB.run(`INSERT INTO notices (place_id, number, version_number, lines, word, created_at, created_by) VALUES ('${placeId}', ${number}, 1, '[]', '一言${number}番', '', 'a')`)
    }
    for (let number = 1; number <= MAX_SENT_REPLIES + 2; number++) {
      DB.run(`INSERT INTO answers (place_id, notice_number, number, version_number, lines, word, created_at, created_by) VALUES ('${placeId}', 52, ${number}, 1, '[]', '返信${number}番', '', 'a')`)
    }
    const sent = fakeClaude()
    await ask(env, placeId)
    const text = content(sent[0])[0].text ?? ''
    expect(text.match(/^気づき \d+:/gm)).toHaveLength(MAX_SENT_NOTICES)
    expect(text).toContain('古い 2 件は省いています')
    expect(text).not.toContain('一言2番')
    expect(text).toContain('一言3番')
    expect(text).not.toContain('返信2番')
    expect(text).toContain('返信3番')
  })

  it('版が増えた後は、新しい版の画面を送る', async () => {
    const { env, placeId } = await makePlace()
    const next = { ...layout, parts: [{ tag: 'h1', text: '直した後の見出し', x: 0, y: 0, w: 375, h: 50 }] }
    expect((await handle(upload(`/api/places/${placeId}/versions`, next, png, solving(env, placeId)), env)).status).toBe(201)
    const sent = fakeClaude()
    await ask(env, placeId)
    expect(content(sent[0])[0].text).toContain('直した後の見出し')
    expect(content(sent[0])[0].text).not.toContain('会員登録')
  })
})

describe('返す物', () => {
  it('基にした考え方を付けて返す。気づきに触れた物が先で、3つまで。無い番号は null', async () => {
    const { env, placeId } = await makePlace()
    await put(env, placeId, 40, 15, '一言')
    fakeClaude({ suggestions: [answer('あ', null), answer('い', 99), answer('う', 1), answer('え', null)] })
    const response = await ask(env, placeId)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const { suggestions } = (await response.json()) as SuggestionsData
    expect(suggestions.map((one) => [one.title, one.noticeNumber])).toEqual([['う', 1], ['あ', null], ['い', null]])
    expect(suggestions[0].basis).toBe('Apple HIG: 押せる物の大きさ')
  })

  it('形の違う返事は、受け付けない', () => {
    expect(readSuggestions('こんにちは', [])).toBeNull()
    expect(readSuggestions('{"suggestions":[]}', [])).toBeNull()
    expect(readSuggestions('{"suggestions":[{"title":"題"},null]}', [])).toBeNull()
  })

  it('聞いても、場の気づきと履歴は変わらない', async () => {
    const { env, placeId, DB } = await makePlace()
    await put(env, placeId, 40, 15, '一言')
    const tables = () => JSON.stringify(['places', 'versions', 'notices', 'answers', 'history'].map((table) => DB.rows(`SELECT * FROM ${table}`)))
    const before = tables()
    fakeClaude()
    await ask(env, placeId)
    expect(tables()).toBe(before)
    expect(JSON.stringify(DB.rows('SELECT * FROM suggestion_requests'))).not.toContain('192.0.2.1')
  })
})

describe('断る時', () => {
  it('鍵が無い時は 503。AI は呼ばず、回数も数えない', async () => {
    const { env, placeId, DB } = await makePlace(layout, { key: null })
    const sent = fakeClaude()
    const response = await ask(env, placeId)
    expect([response.status, await response.json()]).toEqual([503, { error: 'suggest_not_configured' }])
    expect(sent).toHaveLength(0)
    expect(DB.rows('SELECT * FROM suggestion_requests')).toHaveLength(0)
  })

  it('ほかのサイトから送れる形（JSON の頭が無い POST）は 400。AI は呼ばない', async () => {
    const { env, placeId } = await makePlace()
    const sent = fakeClaude()
    for (const headers of [undefined, { 'Content-Type': 'text/plain' }]) {
      const response = await handle(new Request(`https://secret-host.test/api/places/${placeId}/suggestions`, { method: 'POST', headers }), env)
      expect(response.status).toBe(400)
    }
    expect(sent).toHaveLength(0)
  })

  it('地図の無い版で気づきも無い時は、送る物が無いので聞かない', async () => {
    const { env, placeId, DB } = await makePlace()
    DB.run('UPDATE versions SET layout = NULL')
    const sent = fakeClaude()
    expect((await ask(env, placeId)).status).toBe(502)
    expect(sent).toHaveLength(0)
  })

  it.each([
    ['PNG', [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 4, 146, 0, 0, 35, 40]],
    ['JPEG', [255, 216, 255, 224, 0, 4, 0, 0, 255, 192, 0, 11, 8, 35, 40, 4, 146, 1, 1, 17, 0]],
  ])('縦が 8000px を超える %s は 413', async (kind, head) => {
    const { env, placeId } = await makePlace(null, { image: new Uint8Array(head), headers: kind === 'JPEG' ? { 'Content-Type': 'image/jpeg' } : {} })
    const sent = fakeClaude()
    expect((await ask(env, placeId)).status).toBe(413)
    expect(sent).toHaveLength(0)
  })

  it('代わりのモデルが答えた時は、切り替えの印より後ろを読む', async () => {
    const { env, placeId } = await makePlace()
    vi.stubGlobal('fetch', async () =>
      Response.json({
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-4-8',
        content: [
          { type: 'text', text: '{"sugg' },
          { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } },
          { type: 'text', text: JSON.stringify({ suggestions: [answer('代わりの題', null)] }) },
        ],
        stop_reason: 'end_turn',
        usage: { input_tokens: 1, output_tokens: 1 },
      }),
    )
    const { suggestions } = (await (await ask(env, placeId)).json()) as SuggestionsData
    expect(suggestions[0].title).toBe('代わりの題')
  })

  it('無い場は 404。GET は 404', async () => {
    const { env, placeId } = await makePlace()
    expect((await ask(env, 'none')).status).toBe(404)
    expect((await handle(new Request(`https://secret-host.test/api/places/${placeId}/suggestions`), env)).status).toBe(404)
  })

  it('端末ごとに1時間10回、場ごとに1時間20回。超えると 429 で、AI は呼ばない。1時間たつと、また聞ける', async () => {
    const { env, placeId, DB } = await makePlace()
    const sent = fakeClaude()
    for (let time = 0; time < 10; time++) expect((await ask(env, placeId)).status).toBe(200)
    const busy = await ask(env, placeId)
    expect([busy.status, await busy.json()]).toEqual([429, { error: 'suggest_busy' }])
    expect(sent).toHaveLength(10)
    for (let time = 0; time < 10; time++) expect((await ask(env, placeId, '192.0.2.2')).status).toBe(200)
    expect((await ask(env, placeId, '192.0.2.3')).status).toBe(429)
    expect(sent).toHaveLength(20)
    DB.run("UPDATE suggestion_requests SET created_at = '2000-01-01T00:00:00.000Z'")
    expect((await ask(env, placeId)).status).toBe(200)
    expect(DB.rows('SELECT * FROM suggestion_requests')).toHaveLength(1)
  })

  it('画像が 5MB を超える時は 413 で、AI は呼ばない', async () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1)
    big.set(png)
    const { env, placeId } = await makePlace(null, { image: big })
    const sent = fakeClaude()
    const response = await ask(env, placeId)
    expect([response.status, await response.json()]).toEqual([413, { error: 'too_large' }])
    expect(sent).toHaveLength(0)
  })

  it.each([
    ['AI が断った', { stopReason: 'refusal', text: '' }],
    ['API の失敗', { status: 500 }],
    ['API が混んでいる', { status: 429 }],
    ['形の違う答え', { text: 'すみません' }],
  ])('%s時は 502', async (_, reply) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { env, placeId } = await makePlace()
    const sent = fakeClaude(reply)
    const response = await ask(env, placeId)
    expect([response.status, await response.json()]).toEqual([502, { error: 'suggest_failed' }])
    // やり直さない（1分を超えないように）
    expect(sent).toHaveLength(1)
  })
})
