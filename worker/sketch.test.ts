import { describe, expect, it } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「ミニスペース」。気づきを置く時に、ミニスペースの絵も、その気づきの物として残る
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
const sketch = { color: '#1e88e5', width: 4, points: [[0, 0], [50, 75], [100, 100]] }

type Env = ReturnType<typeof fakeEnv>['env']

async function newPlace(env: Env): Promise<string> {
  const response = await handle(
    new Request('https://example.test/api/places', {
      method: 'POST',
      body: png,
      headers: { 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent('作る人') },
    }),
    env,
  )
  return ((await response.json()) as { placeId: string }).placeId
}

const place = (env: Env, placeId: string, body: unknown) => {
  const text = JSON.stringify(body)
  return handle(
    new Request(`https://example.test/api/places/${placeId}/notices`, {
      method: 'POST',
      body: text,
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent('見る人') },
    }),
    env,
  )
}
const readNotices = async (env: Env, placeId: string) =>
  ((await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as { notices: { sketch: unknown }[] }).notices

describe('ミニスペースの絵（POST /api/places/:placeId/notices の sketch）', () => {
  it('絵を送ると、気づきと一緒に残り、置いた時の返事と、場を読んだ時に出る（AT-4）', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const response = await place(env, placeId, { lines: [line], word: '', sketch: [sketch, { ...sketch, extra: 1 }] })
    expect(response.status).toBe(201)
    expect(((await response.json()) as { sketch: unknown }).sketch).toEqual([sketch, sketch])
    expect((await readNotices(env, placeId))[0].sketch).toEqual([sketch, sketch])
  })

  it('絵が無くても置ける。絵は [] で出る（AT-5）', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    expect((await place(env, placeId, { lines: [line], word: '' })).status).toBe(201)
    expect((await readNotices(env, placeId))[0].sketch).toEqual([])
  })

  it('絵だけで、画面の上の線が無い時は、置かない', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const response = await place(env, placeId, { lines: [], word: '', sketch: [sketch] })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'no_lines' })
  })

  it.each([
    ['配列でない', 'え'],
    ['null', null],
    ['点が割合の外', [{ ...sketch, points: [[0, 0], [101, 5]] }]],
    ['色の形が違う', [{ ...sketch, color: 'red' }]],
    ['点が1つ', [{ ...sketch, points: [[1, 1]] }]],
  ])('絵の形が違う時は、断って置かない（%s）', async (_name, bad) => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    const response = await place(env, placeId, { lines: [line], word: '', sketch: bad })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'bad_notice' })
    expect(DB.rows('SELECT number FROM notices')).toEqual([])
  })

  it('付いてきた版でも、絵は形を変えずに出る（AT-8）', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    await place(env, placeId, { lines: [line], word: '', sketch: [sketch] })
    const other = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9, 9])
    const added = await handle(
      new Request(`https://example.test/api/places/${placeId}/versions`, {
        method: 'POST',
        body: other,
        headers: { 'Content-Type': 'image/png', 'Content-Length': String(other.byteLength), 'X-File-Name': 'b.png', 'X-Name': encodeURIComponent('作る人'), ...solving(env, placeId) },
      }),
      env,
    )
    expect(added.status).toBe(201)
    const read = (await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as {
      notices: { sketch: unknown; appearances: { versionNumber: number }[] }[]
    }
    const [notice] = read.notices
    expect(notice.appearances.map((one) => one.versionNumber)).toEqual([1, 2])
    expect(notice.sketch).toEqual([sketch])
  })
})
