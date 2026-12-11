import { describe, expect, it } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「前に入った場」の受け口の分。覚えている場の数を、まとめて読む。

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const base = 'https://example.test/api/places'
type Env = ReturnType<typeof fakeEnv>['env']

async function newPlace(env: Env): Promise<string> {
  const response = await handle(
    new Request(base, {
      method: 'POST',
      body: png,
      headers: { 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength), 'X-File-Name': 'home.png', 'X-Name': 'tester' },
    }),
    env,
  )
  expect(response.status).toBe(201)
  return ((await response.json()) as { placeId: string }).placeId
}

function ask(env: Env, body: string) {
  return handle(
    new Request(`${base}/counts`, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(body).byteLength) },
    }),
    env,
  )
}

describe('POST /api/places/counts', () => {
  it('場ごとに、解決していない気づきの数と、灯った明かりの数を返す。無い場は、載らない', async () => {
    const { env } = fakeEnv()
    const first = await newPlace(env)
    const second = await newPlace(env)
    const db = env.DB as unknown as { run: (sql: string) => void; rows: (sql: string) => unknown[] }
    for (const [number, lit] of [[1, 0], [2, 0], [3, 1]]) {
      db.run(`INSERT INTO notices (place_id, number, version_number, lines, word, created_at, created_by, lit) VALUES ('${first}', ${number}, 1, '[]', 'ここ', '', '見る人', ${lit})`)
    }
    const before = db.rows('SELECT * FROM history').length

    const response = await ask(env, JSON.stringify({ placeIds: [first, second, 'nothing'] }))
    expect(response.status).toBe(200)
    const { places } = (await response.json()) as { places: { placeId: string; open: number; lit: number }[] }
    expect(places).toHaveLength(2)
    expect(places).toContainEqual({ placeId: first, open: 2, lit: 1 })
    expect(places).toContainEqual({ placeId: second, open: 0, lit: 0 })
    // 読むだけで、履歴には何も残さない
    expect(db.rows('SELECT * FROM history')).toHaveLength(before)
  })

  it('本物の長さ（16文字）の番号が20個でも、通る', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    expect(placeId).toHaveLength(16)
    const response = await ask(env, JSON.stringify({ placeIds: [placeId, ...Array(19).fill('x'.repeat(16))] }))
    expect(response.status).toBe(200)
    expect(((await response.json()) as { places: unknown[] }).places).toHaveLength(1)
  })

  it('場の番号が無い時は、空。形が違う時と、20個を超える時は、断る', async () => {
    const { env } = fakeEnv()
    const empty = await ask(env, '{"placeIds":[]}')
    expect(await empty.json()).toEqual({ places: [] })
    for (const body of ['{', '{}', '{"placeIds":"a"}', '{"placeIds":[1]}', JSON.stringify({ placeIds: Array(21).fill('a') })]) {
      const response = await ask(env, body)
      expect(response.status, body).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_places' })
    }
    expect((await ask(env, JSON.stringify({ placeIds: ['a'.repeat(2000)] }))).status).toBe(413)
  })
})
