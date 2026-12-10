import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「タブ」の受け口の分。「＋」から作った場が元の場とつながり、どの場から読んでも、同じタブが作った順に並ぶ。

// 確かめに使う知らせ先は、形だけの物（本物の知らせ先は、リポジトリに書かない）
const webhook = 'https://discord.com/api/webhooks/123456789/test-token_ABC'
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const base = 'https://example.test/api/places'
type Env = ReturnType<typeof fakeEnv>['env']
type Tab = { placeId: string; fileName: string; open: number }

afterEach(() => vi.restoreAllMocks())

function create(fileName: string, headers: Record<string, string> = {}) {
  return new Request(base, {
    method: 'POST',
    body: png,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(png.byteLength),
      'X-File-Name': encodeURIComponent(fileName),
      'X-Name': encodeURIComponent('作る人'),
      ...headers,
    },
  })
}

async function newPlace(env: Env, fileName: string, headers: Record<string, string> = {}): Promise<string> {
  const response = await handle(create(fileName, headers), env)
  expect(response.status).toBe(201)
  return ((await response.json()) as { placeId: string }).placeId
}

async function tabsOf(env: Env, placeId: string): Promise<Tab[]> {
  const response = await handle(new Request(`${base}/${placeId}`), env)
  expect(response.status).toBe(200)
  return ((await response.json()) as { tabs: Tab[] }).tabs
}

function notice(placeId: string) {
  const text = JSON.stringify({ lines: [{ color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }], word: 'ここ' })
  return new Request(`${base}/${placeId}/notices`, {
    method: 'POST',
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent('見る人') },
  })
}

describe('決まり「タブ」（受け口）', () => {
  it('「＋」を使っていない場では、タブは、その場の1つだけ（名前は1つ目の版のファイルの名前）', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env, 'a.html')
    expect(await tabsOf(env, a)).toEqual([{ placeId: a, fileName: 'a.html', open: 0 }])
  })

  it('「＋」から作った場は、元の場とつながり、どの場から読んでも、同じタブが作った順に並ぶ', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env, 'a.html')
    const b = await newPlace(env, 'b.html', { 'X-From-Place': a })
    // 「＋」から作った場の「＋」から作っても、同じつながりに入る
    const c = await newPlace(env, 'c.png', { 'X-From-Place': b })
    const expected = [
      { placeId: a, fileName: 'a.html', open: 0 },
      { placeId: b, fileName: 'b.html', open: 0 },
      { placeId: c, fileName: 'c.png', open: 0 },
    ]
    expect(await tabsOf(env, a)).toEqual(expected)
    expect(await tabsOf(env, b)).toEqual(expected)
    expect(await tabsOf(env, c)).toEqual(expected)
  })

  it('つながっていない場は、タブに出ない', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env, 'a.html')
    const other = await newPlace(env, 'other.html')
    await newPlace(env, 'b.html', { 'X-From-Place': a })
    expect((await tabsOf(env, a)).map((tab) => tab.fileName)).toEqual(['a.html', 'b.html'])
    expect(await tabsOf(env, other)).toEqual([{ placeId: other, fileName: 'other.html', open: 0 }])
  })

  it('合言葉で開いた場からも、同じタブが出る（合言葉は、場ごと）', async () => {
    const { env, DB } = fakeEnv()
    const a = await newPlace(env, 'a.html')
    const b = await newPlace(env, 'b.html', { 'X-From-Place': a })
    const [row] = DB.rows(`SELECT password FROM places WHERE id = '${b}'`) as { password: string }[]
    const [rowA] = DB.rows(`SELECT password FROM places WHERE id = '${a}'`) as { password: string }[]
    expect(row.password).not.toBe(rowA.password)
    const text = JSON.stringify({ password: row.password })
    const opened = await handle(
      new Request(`${base}/open`, { method: 'POST', body: text, headers: { 'Content-Type': 'application/json', 'Content-Length': String(text.length) } }),
      env,
    )
    const { placeId } = (await opened.json()) as { placeId: string }
    expect(placeId).toBe(b)
    expect((await tabsOf(env, placeId)).map((tab) => tab.placeId)).toEqual([a, b])
  })

  it('タブには、その場の、解決していない気づきの数が出る（「直す!」が付いた気づきは、解決した物として数えない）', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env, 'a.html')
    const b = await newPlace(env, 'b.html', { 'X-From-Place': a })
    expect((await handle(notice(b), env)).status).toBe(201)
    expect((await handle(notice(b), env)).status).toBe(201)
    expect((await tabsOf(env, a)).map((tab) => tab.open)).toEqual([0, 2])
    const text = JSON.stringify({ fixed: true })
    const fixed = await handle(
      new Request(`${base}/${b}/notices/1/fix`, {
        method: 'PUT',
        body: text,
        headers: { 'Content-Type': 'application/json', 'Content-Length': String(text.length), 'X-Name': encodeURIComponent('直す人') },
      }),
      env,
    )
    expect(fixed.status).toBe(200)
    expect((await tabsOf(env, a)).map((tab) => tab.open)).toEqual([0, 1])
  })

  it('元の場が無い時と、場の番号の形でない時は、400 と bad_from（場はできない）', async () => {
    const { env, DB } = fakeEnv()
    for (const from of ['abcdefghijklmnop', 'short', "a' OR 1=1 --xxxxx"]) {
      const response = await handle(create('b.html', { 'X-From-Place': from }), env)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_from' })
    }
    expect(DB.rows('SELECT id FROM places')).toEqual([])
  })

  it('「＋」から作った場は、元の場の Discord の知らせ先を、そのまま使う（送られた知らせ先は使わない）', async () => {
    const sent: { url: string; content: string }[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      sent.push({ url: String(input), content: (JSON.parse(String(init?.body)) as { content: string }).content })
      return new Response(null, { status: 204 })
    })
    const { env } = fakeEnv()
    const a = await newPlace(env, 'a.html', { 'X-Discord-Webhook': encodeURIComponent(webhook) })
    const b = await newPlace(env, 'b.html', {
      'X-From-Place': a,
      'X-Discord-Webhook': encodeURIComponent('https://discord.com/api/webhooks/999/other'),
    })
    expect((await handle(notice(b), env)).status).toBe(201)
    expect(sent.map((one) => one.url)).toEqual([webhook, webhook, webhook])
    expect(sent[2].content).toContain(`/review/${b}`)
  })

  it('知らせ先の無い場の「＋」から作った場では、知らせは出ない', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    const { env } = fakeEnv()
    const a = await newPlace(env, 'a.html')
    const b = await newPlace(env, 'b.html', { 'X-From-Place': a })
    expect((await handle(notice(b), env)).status).toBe(201)
    expect(spy).not.toHaveBeenCalled()
  })
})
