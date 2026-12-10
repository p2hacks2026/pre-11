import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「取り組む」の受け口: カードの「取り組む」で「◯◯さん取り組み中」の札が付き、誰でも外せる。

// 確かめに使う知らせ先は、形だけの物（本物の知らせ先は、リポジトリに書かない）
const webhook = 'https://discord.com/api/webhooks/123456789/test-token_ABC'
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const base = 'https://example.test/api/places'
type Env = ReturnType<typeof fakeEnv>['env']
type Notice = { number: number; workingBy: string | null }

afterEach(() => vi.restoreAllMocks())

function json(path: string, body: unknown, name: string, method = 'POST') {
  const text = JSON.stringify(body)
  return new Request(`${base}${path}`, {
    method,
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) },
  })
}

async function placeWithNotice(env: Env, discord?: string): Promise<string> {
  const created = await handle(
    new Request(base, {
      method: 'POST',
      body: png,
      headers: {
        'Content-Type': 'image/png',
        'Content-Length': String(png.byteLength),
        'X-File-Name': 'a.png',
        'X-Name': encodeURIComponent('作る人'),
        ...(discord ? { 'X-Discord-Webhook': encodeURIComponent(discord) } : {}),
      },
    }),
    env,
  )
  const { placeId } = (await created.json()) as { placeId: string }
  const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
  expect((await handle(json(`/${placeId}/notices`, { lines: [line], word: 'ここ' }, '置く人'), env)).status).toBe(201)
  return placeId
}

const work = (placeId: string, working: unknown, name: string) => json(`/${placeId}/notices/1/work`, { working }, name, 'PUT')

async function workingOf(env: Env, placeId: string): Promise<string | null> {
  const place = (await (await handle(new Request(`${base}/${placeId}`), env)).json()) as { notices: Notice[] }
  return place.notices[0].workingBy
}

async function historyOf(env: Env, placeId: string) {
  const data = (await (await handle(new Request(`${base}/${placeId}/history`), env)).json()) as {
    rows: { kind: string; noticeNumber: number | null; createdBy: string }[]
  }
  return data.rows
}

describe('決まり「取り組む」（受け口）', () => {
  it('置いたばかりの気づきには、札が無い', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    expect(await workingOf(env, placeId)).toBeNull()
  })

  it('「取り組む」で、押した人の名前の札が付き、場を読むと、ほかの人にも出る', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    const response = await handle(work(placeId, true, 'Aさん'), env)
    expect(response.status).toBe(200)
    expect(((await response.json()) as Notice).workingBy).toBe('Aさん')
    expect(await workingOf(env, placeId)).toBe('Aさん')
  })

  it('取り組み中の気づきを、別の名前の人が「取り組みをやめる」で外せる', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(work(placeId, true, 'Aさん'), env)
    const response = await handle(work(placeId, false, 'Bさん'), env)
    expect(response.status).toBe(200)
    expect(((await response.json()) as Notice).workingBy).toBeNull()
  })

  it('もう札が付いている時に「取り組む」が届いても、先に押した人の札のまま', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(work(placeId, true, 'Aさん'), env)
    const response = await handle(work(placeId, true, 'Bさん'), env)
    expect(((await response.json()) as Notice).workingBy).toBe('Aさん')
  })

  it('気づきを置き、「取り組む」、「取り組みをやめる」を押すと、変更の履歴に、その3つが名前と一緒に3行出る。Discord には知らせない', async () => {
    const sent: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      sent.push(String(input))
      return new Response(null, { status: 204 })
    })
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env, webhook)
    const before = sent.length
    await handle(work(placeId, true, 'Aさん'), env)
    await handle(work(placeId, false, 'Bさん'), env)
    expect(sent.length).toBe(before)
    const rows = await historyOf(env, placeId)
    expect(rows.slice(0, 3).map((row) => [row.kind, row.noticeNumber, row.createdBy])).toEqual([
      ['work_stopped', 1, 'Bさん'],
      ['work_started', 1, 'Aさん'],
      ['notice_placed', 1, '置く人'],
    ])
  })

  it('変わらなかった時（札がある時の「取り組む」、札が無い時の「やめる」）は、履歴に残さない', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(work(placeId, false, 'Aさん'), env)
    await handle(work(placeId, true, 'Aさん'), env)
    await handle(work(placeId, true, 'Bさん'), env)
    expect((await historyOf(env, placeId)).filter((row) => row.kind.startsWith('work_')).map((row) => row.kind)).toEqual(['work_started'])
  })

  it('解決した気づきの札は、変えられない（409 と solved。履歴も増えない）', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await env.DB.prepare('UPDATE notices SET lit = 1 WHERE place_id = ? AND number = 1').bind(placeId).run()
    const before = await historyOf(env, placeId)
    const refused = await handle(work(placeId, true, 'Aさん'), env)
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'solved' })
    expect(await workingOf(env, placeId)).toBeNull()
    expect(await historyOf(env, placeId)).toEqual(before)
  })

  it('大きすぎる本文は、413 と too_large', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    const refused = await handle(work(placeId, 'x'.repeat(2_000), 'Aさん'), env)
    expect(refused.status).toBe(413)
    expect(await refused.json()).toEqual({ error: 'too_large' })
  })

  it('形が違う時は 400 と bad_work、名前が無い時は 400、無い気づきは 404', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    for (const body of ['yes', 1, null]) {
      const response = await handle(work(placeId, body, 'Aさん'), env)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_work' })
    }
    expect((await handle(work(placeId, true, ''), env)).status).toBe(400)
    expect((await handle(json(`/${placeId}/notices/9/work`, { working: true }, 'Aさん', 'PUT'), env)).status).toBe(404)
    expect((await handle(json(`/${placeId}/notices/1/work`, { working: true }, 'Aさん', 'POST'), env)).status).toBe(404)
    expect(await workingOf(env, placeId)).toBeNull()
  })
})
