import { afterEach, describe, expect, it, vi } from 'vitest'
import { discordMessage } from './discord.ts'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 確かめに使う知らせ先は、形だけの物（本物の知らせ先は、リポジトリに書かない）
const webhook = 'https://discord.com/api/webhooks/123456789/test-token_ABC'
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
const base = 'https://example.test/api/places'
type Env = ReturnType<typeof fakeEnv>['env']

const upload = (path: string, name: string, discord?: string) =>
  new Request(`${base}${path}`, {
    method: 'POST',
    body: png,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(png.byteLength),
      'X-File-Name': 'a.png',
      'X-Name': encodeURIComponent(name),
      ...(discord !== undefined ? { 'X-Discord-Webhook': encodeURIComponent(discord) } : {}),
    },
  })
const json = (path: string, method: string, body: unknown, name: string) => {
  const text = JSON.stringify(body)
  return new Request(`${base}${path}`, {
    method,
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) },
  })
}

/** Discord へ送った物を覚える。ほかの所への fetch は、無い */
function spyDiscord(response: () => Promise<Response> = async () => new Response(null, { status: 204 })) {
  const sent: { url: string; body: { content: string; allowed_mentions: unknown } }[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
    return response()
  })
  return sent
}
afterEach(() => vi.restoreAllMocks())

async function newPlace(env: Env, discord?: string): Promise<string> {
  const response = await handle(upload('', '作る人', discord), env)
  expect(response.status).toBe(201)
  return ((await response.json()) as { placeId: string }).placeId
}

describe('決まり「Discord への知らせ」', () => {
  it('知らせ先を入れて場を作ると、作った人の名前と場の URL が入った知らせが、その知らせ先に出る', async () => {
    const sent = spyDiscord()
    const { env } = fakeEnv()
    const placeId = await newPlace(env, webhook)
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe(webhook)
    expect(sent[0].body.content).toBe(`作る人 さんが、場を作りました（版 1）\nhttps://example.test/review/${placeId}`)
    // 名前に @everyone などが入っていても、誰も呼び出さない
    expect(sent[0].body.allowed_mentions).toEqual({ parse: [] })
  })

  it('気づきを置くと、置いた人の名前、場の URL、気づきの番号が入った知らせが出る', async () => {
    const sent = spyDiscord()
    const { env } = fakeEnv()
    const placeId = await newPlace(env, webhook)
    const placed = await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    expect(placed.status).toBe(201)
    expect(sent.at(-1)?.body.content).toBe(`見る人 さんが、気づき 1 を置きました\nhttps://example.test/review/${placeId}`)
  })

  it('知らせ先を入れずに作った場では、知らせは出ないが、気づきは置かれる', async () => {
    const sent = spyDiscord()
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const placed = await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    expect(placed.status).toBe(201)
    expect(sent).toHaveLength(0)
  })

  it('返信を置いた時、「直す!」を付けた時、解決で版が増えた時と解決した時（気づきごと）は、知らせが出る', async () => {
    const sent = spyDiscord()
    const { env } = fakeEnv()
    const placeId = await newPlace(env, webhook)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    await handle(json(`/${placeId}/notices/1/answers`, 'POST', { lines: [], word: '直しました' }, '作る人'), env)
    await handle(json(`/${placeId}/notices/1/fix`, 'PUT', { fixed: true }, '直す人'), env)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    const adding = upload(`/${placeId}/versions`, '作る人')
    adding.headers.set('X-Solve', '2,3')
    adding.headers.set('X-Base-Version', '1')
    await handle(adding, env)
    expect(sent.slice(2).map((one) => one.body.content.split('\n')[0])).toEqual([
      '作る人 さんが、気づき 1 に返信を置きました',
      '直す人 さんが、気づき 1 に「直す!」を付けました',
      '見る人 さんが、気づき 2 を置きました',
      '見る人 さんが、気づき 3 を置きました',
      '作る人 さんが、直した画面を足しました（版 2）',
      '作る人 さんが、気づき 2 を解決しました',
      '作る人 さんが、気づき 3 を解決しました',
    ])
  })

  it('「!」を足した時と、「直す!」を外した時は、知らせは出ない', async () => {
    const sent = spyDiscord()
    const { env } = fakeEnv()
    const placeId = await newPlace(env, webhook)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    const before = sent.length
    const bang = await handle(new Request(`${base}/${placeId}/notices/1/bangs`, { method: 'POST', headers: { 'X-Name': encodeURIComponent('別の人') } }), env)
    expect(bang.status).toBe(200)
    const off = await handle(json(`/${placeId}/notices/1/fix`, 'PUT', { fixed: false }, '別の人'), env)
    expect(off.status).toBe(200)
    expect(sent).toHaveLength(before)
  })

  it('知らせが出せなくても（Discord が断った時、届かなかった時）、やった事は成り立つ', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    spyDiscord(async () => new Response(null, { status: 500 }))
    const { env } = fakeEnv()
    const placeId = await newPlace(env, webhook)
    vi.mocked(globalThis.fetch).mockRejectedValue(new Error('届かない'))
    const placed = await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    expect(placed.status).toBe(201)
    // 記録には、知らせ先を書かない
    for (const call of logged.mock.calls) expect(String(call[0])).not.toContain('test-token')
  })

  it('Discord の Webhook でない知らせ先は、断る（場は作らない）', async () => {
    const sent = spyDiscord()
    const { env, DB } = fakeEnv()
    for (const bad of ['https://example.com/api/webhooks/1/x', 'http://discord.com/api/webhooks/1/x', 'https://discord.com/api/other/1/x', 'not a url']) {
      const response = await handle(upload('', '作る人', bad), env)
      expect(response.status, bad).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_discord' })
    }
    expect(DB.rows('SELECT * FROM places')).toEqual([])
    expect(sent).toHaveLength(0)
  })

  it('場を読んでも、知らせ先は返らない', async () => {
    spyDiscord()
    const { env } = fakeEnv()
    const placeId = await newPlace(env, webhook)
    const text = await (await handle(new Request(`${base}/${placeId}`), env)).text()
    expect(text).not.toContain('discord')
    expect(text).not.toContain('test-token')
  })

  it('知らせの文には、やった人の名前、何をしたか、場の URL が入る', () => {
    expect(discordMessage({ kind: 'version_added', by: 'A', version: 3 }, 'https://x/review/p')).toBe('A さんが、直した画面を足しました（版 3）\nhttps://x/review/p')
  })
})
