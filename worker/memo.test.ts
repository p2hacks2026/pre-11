import { afterEach, describe, expect, it, vi } from 'vitest'
import { MEMO_MAX_LINES } from '../shared/notices.ts'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「ミニメモ」の受け口: カードの「かく」で描いた線を、「のせる」で、その気づきのミニメモに足す。足すだけで、消せない。200本まで。

// 確かめに使う知らせ先は、形だけの物（本物の知らせ先は、リポジトリに書かない）
const webhook = 'https://discord.com/api/webhooks/123456789/test-token_ABC'
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const base = 'https://example.test/api/places'
type Env = ReturnType<typeof fakeEnv>['env']
type Line = { color: string; width: number; points: [number, number][] }

afterEach(() => vi.restoreAllMocks())

const pen = (color: string, y = 10): Line => ({ color, width: 3, points: [[10, y], [60, y + 5]] })
// 消しゴムは、紙の色の太い線
const eraser: Line = { color: '#efe9dc', width: 24, points: [[5, 10], [70, 18]] }

function json(path: string, body: unknown, name = '描く人', method = 'POST') {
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
  const placed = await handle(json(`/${placeId}/notices`, { lines: [pen('#e53935')], word: 'ここ' }, '置く人'), env)
  expect(placed.status).toBe(201)
  return placeId
}

const memo = (placeId: string, lines: Line[], name = '描く人') => json(`/${placeId}/notices/1/memo`, { lines }, name)

async function sketchOf(env: Env, placeId: string): Promise<Line[]> {
  const place = (await (await handle(new Request(`${base}/${placeId}`), env)).json()) as { notices: { sketch: Line[] }[] }
  return place.notices[0].sketch
}

describe('決まり「ミニメモ」（受け口）', () => {
  it('「のせる」で、描いた線（消しゴムの線も）が、そのミニメモに足され、場を読むと出る', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    const response = await handle(memo(placeId, [pen('#000000'), eraser]), env)
    expect(response.status).toBe(200)
    expect(((await response.json()) as { sketch: Line[] }).sketch).toEqual([pen('#000000'), eraser])
    expect(await sketchOf(env, placeId)).toEqual([pen('#000000'), eraser])
  })

  it('別の名前の人が描き足すと、前の人の絵に、その線が足される（前の線は、消えない）', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(memo(placeId, [pen('#000000')], 'Aさん'), env)
    await handle(memo(placeId, [pen('#1e88e5', 30), pen('#fdd835', 50)], 'Bさん'), env)
    expect(await sketchOf(env, placeId)).toEqual([pen('#000000'), pen('#1e88e5', 30), pen('#fdd835', 50)])
  })

  it('気づきの線が大きくて、足すと表の1行に入りきらない時も、500 ではなく、409 と memo_full', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    // 置いた線が、とても大きい気づき（受け口に直接送った物など）
    await env.DB.prepare('UPDATE notices SET lines = ? WHERE place_id = ? AND number = 1')
      .bind(JSON.stringify([{ color: '#e53935', width: 2, points: Array.from({ length: 200_000 }, () => [10, 10]) }]), placeId)
      .run()
    const refused = await handle(memo(placeId, [pen('#000000')]), env)
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'memo_full' })
  })

  it('解決した気づきのミニメモには、足せない（409 と solved。絵は、解決した時のまま）', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(memo(placeId, [pen('#000000')]), env)
    await env.DB.prepare('UPDATE notices SET lit = 1 WHERE place_id = ? AND number = 1').bind(placeId).run()
    const refused = await handle(memo(placeId, [pen('#1e88e5')]), env)
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'solved' })
    expect(await sketchOf(env, placeId)).toEqual([pen('#000000')])
  })

  it('200本あるミニメモに、もう1本足そうとすると、どの線も足されず、409 と memo_full', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    const many = Array.from({ length: MEMO_MAX_LINES - 1 }, (_, index) => pen('#000000', index % 90))
    expect((await handle(memo(placeId, many), env)).status).toBe(200)
    // ちょうど 200 本までは、足せる
    expect((await handle(memo(placeId, [pen('#e53935')]), env)).status).toBe(200)
    expect(await sketchOf(env, placeId)).toHaveLength(MEMO_MAX_LINES)
    const refused = await handle(memo(placeId, [pen('#1e88e5')]), env)
    expect(refused.status).toBe(409)
    expect(await refused.json()).toEqual({ error: 'memo_full' })
    expect(await sketchOf(env, placeId)).toHaveLength(MEMO_MAX_LINES)
  })

  it('足すと 200 本を超える時は、その「のせる」の線は、どれも足されない', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(memo(placeId, Array.from({ length: 199 }, () => pen('#000000'))), env)
    const refused = await handle(memo(placeId, [pen('#e53935'), pen('#e53935')]), env)
    expect(refused.status).toBe(409)
    expect(await sketchOf(env, placeId)).toHaveLength(199)
  })

  it('変更の履歴に「ミニメモに描いた」が、気づきの番号と名前と一緒に残り、Discord には知らせない', async () => {
    const sent: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      sent.push(String(input))
      return new Response(null, { status: 204 })
    })
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env, webhook)
    const before = sent.length
    await handle(memo(placeId, [pen('#000000')], 'Cさん'), env)
    expect(sent.length).toBe(before)
    const history = (await (await handle(new Request(`${base}/${placeId}/history`), env)).json()) as {
      rows: { kind: string; noticeNumber: number | null; createdBy: string }[]
    }
    expect(history.rows[0]).toMatchObject({ kind: 'memo_drawn', noticeNumber: 1, createdBy: 'Cさん' })
  })

  it('線が無い時・形が違う時は、断る（何も足さない）', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    const cases: [unknown, string][] = [
      [{ lines: [] }, 'no_lines'],
      [{}, 'bad_memo'],
      [{ lines: [{ color: 'red', width: 3, points: [[1, 1], [2, 2]] }] }, 'bad_memo'],
      [{ lines: [{ color: '#000000', width: 3, points: [[1, 1], [200, 2]] }] }, 'bad_memo'],
      [{ lines: [{ color: '#000000', width: 3, points: [[1, 1]] }] }, 'bad_memo'],
    ]
    for (const [body, error] of cases) {
      const response = await handle(json(`/${placeId}/notices/1/memo`, body), env)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await response.json()).toEqual({ error })
    }
    expect(await sketchOf(env, placeId)).toEqual([])
  })

  it('名前が無い時は 400、無い気づきは 404', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    const noName = json(`/${placeId}/notices/1/memo`, { lines: [pen('#000000')] }, '')
    expect((await handle(noName, env)).status).toBe(400)
    const missing = await handle(json(`/${placeId}/notices/9/memo`, { lines: [pen('#000000')] }), env)
    expect(missing.status).toBe(404)
  })

  it('ミニメモの線を消す受け口は無い（DELETE も PUT も、受けない）', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(memo(placeId, [pen('#000000')]), env)
    for (const method of ['DELETE', 'PUT']) {
      expect((await handle(json(`/${placeId}/notices/1/memo`, { lines: [] }, '消す人', method), env)).status).toBe(404)
    }
    expect(await sketchOf(env, placeId)).toEqual([pen('#000000')])
  })

  it('ミニメモに描いた気づきが新しい版に付いてきても、絵は、同じ気づきの物として出る', async () => {
    const { env } = fakeEnv()
    const placeId = await placeWithNotice(env)
    await handle(memo(placeId, [pen('#000000')]), env)
    const added = await handle(
      new Request(`${base}/${placeId}/versions`, {
        method: 'POST',
        body: png,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength), 'X-File-Name': 'a2.png', 'X-Name': encodeURIComponent('直す人'), ...solving(env, placeId) },
      }),
      env,
    )
    expect(added.status).toBe(201)
    expect(await sketchOf(env, placeId)).toEqual([pen('#000000')])
  })
})
