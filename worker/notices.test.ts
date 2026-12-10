import { describe, expect, it, vi } from 'vitest'
import { MAX_NOTICE_BYTES } from '../shared/notices.ts'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }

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

function placeRequest(placeId: string, body: unknown, headers: Record<string, string> = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return new Request(`https://example.test/api/places/${placeId}/notices`, {
    method: 'POST',
    body: text,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': String(new TextEncoder().encode(text).byteLength),
      'X-Name': encodeURIComponent('見る人'),
      ...headers,
    },
  })
}
const readPlace = async (env: Env, placeId: string) =>
  (await (await handle(new Request(`https://example.test/api/places/${placeId}`), env)).json()) as { notices: unknown[] }

describe('気づきを置く（POST /api/places/:placeId/notices）', () => {
  it('線と一言を送ると、気づき1つになり、1つ目の版に、番号 1 で置かれる', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    const response = await handle(placeRequest(placeId, { lines: [line, line], word: ' 端が切れている ' }), env)
    expect(response.status).toBe(201)
    const notice = (await response.json()) as Record<string, unknown>
    expect(notice).toMatchObject({ number: 1, versionNumber: 1, lines: [line, line], word: '端が切れている', createdBy: '見る人' })
    expect(new Date(notice.createdAt as string).toISOString()).toBe(notice.createdAt)
    expect(DB.rows('SELECT place_id, number, version_number, word, created_by FROM notices')).toEqual([
      { place_id: placeId, number: 1, version_number: 1, word: '端が切れている', created_by: '見る人' },
    ])
  })

  it('一言が無くても、置ける', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    for (const body of [{ lines: [line] }, { lines: [line], word: '' }, { lines: [line], word: '   ' }]) {
      const response = await handle(placeRequest(placeId, body), env)
      expect(response.status).toBe(201)
      expect(((await response.json()) as { word: string }).word).toBe('')
    }
  })

  it('線が1本も無い時は、置かない', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    const response = await handle(placeRequest(placeId, { lines: [], word: '線なし' }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'no_lines' })
    expect(DB.rows('SELECT * FROM notices')).toEqual([])
  })

  it('番号は、その場で置いた順に 1 から。場ごとに数える', async () => {
    const { env } = fakeEnv()
    const first = await newPlace(env)
    const second = await newPlace(env)
    const numbers = []
    for (const placeId of [first, first, second, first]) {
      numbers.push(((await (await handle(placeRequest(placeId, { lines: [line] }), env)).json()) as { number: number }).number)
    }
    expect(numbers).toEqual([1, 2, 1, 3])
  })

  it('置いた気づきは、場を読み直しても、番号の順に出る', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    await handle(placeRequest(placeId, { lines: [line], word: '一つ目' }), env)
    await handle(placeRequest(placeId, { lines: [line, line], word: '二つ目' }), env)
    const place = await readPlace(env, placeId)
    expect(place.notices).toMatchObject([
      { number: 1, versionNumber: 1, lines: [line], word: '一つ目', createdBy: '見る人' },
      { number: 2, versionNumber: 1, lines: [line, line], word: '二つ目', createdBy: '見る人' },
    ])
    expect(await readPlace(env, placeId)).toEqual(place)
  })

  it('気づきが無い場は、空の一覧が出る', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    expect((await readPlace(env, placeId)).notices).toEqual([])
  })

  it('線の、余分な物は残さない', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const response = await handle(placeRequest(placeId, { lines: [{ ...line, extra: '<script>' }], word: 'a', other: 1 }), env)
    expect(((await response.json()) as { lines: unknown }).lines).toEqual([line])
  })

  it('一言は、100文字まで。101文字は、断る', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    expect((await handle(placeRequest(placeId, { lines: [line], word: 'あ'.repeat(100) }), env)).status).toBe(201)
    expect((await handle(placeRequest(placeId, { lines: [line], word: '😀'.repeat(100) }), env)).status).toBe(201)
    const response = await handle(placeRequest(placeId, { lines: [line], word: 'あ'.repeat(101) }), env)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'word_too_long' })
    expect(DB.rows('SELECT number FROM notices')).toHaveLength(2)
  })

  it('形が違う物は、断って、置かない', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    const bodies: unknown[] = [
      '{こわれた',
      'null',
      { word: 'a' },
      { lines: 'a' },
      { lines: [line], word: 1 },
      { lines: [{ ...line, color: 'red' }] },
      { lines: [{ ...line, color: '#e53935;x' }] },
      { lines: [{ ...line, width: 0 }] },
      { lines: [{ ...line, width: 51 }] },
      { lines: [{ ...line, points: [[10, 20]] }] },
      { lines: [{ ...line, points: [[10, 20], [101, 0]] }] },
      { lines: [{ ...line, points: [[10, 20], [-1, 0]] }] },
      { lines: [{ ...line, points: [[10, 20], ['1', 0]] }] },
      { lines: [{ ...line, points: [[10, 20], [1, 2, 3]] }] },
      { lines: [line, null] },
    ]
    for (const body of bodies) {
      const response = await handle(placeRequest(placeId, body), env)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await response.json(), JSON.stringify(body)).toEqual({ error: 'bad_notice' })
    }
    expect(DB.rows('SELECT * FROM notices')).toEqual([])
  })

  it('大きすぎる物は、断る', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    // 点1つで、8文字ほど（[12,50],）
    const points = Array.from({ length: MAX_NOTICE_BYTES / 4 }, (_, index) => [index % 100, 50])
    const response = await handle(placeRequest(placeId, { lines: [{ ...line, points }] }), env)
    expect(response.status).toBe(413)
    expect(await response.json()).toEqual({ error: 'too_large' })
    expect(DB.rows('SELECT * FROM notices')).toEqual([])
  })

  it('大きさ（Content-Length）が分からない時と、偽りの時は、置かない', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    for (const length of ['', '0', 'abc', '1.5']) {
      const response = await handle(placeRequest(placeId, { lines: [line] }, { 'Content-Length': length }), env)
      expect(response.status, length).toBe(400)
      expect(await response.json(), length).toEqual({ error: 'bad_notice' })
    }
    // 小さいと名乗って、大きい物を送った時も、読んだ大きさで断る
    const points = Array.from({ length: MAX_NOTICE_BYTES / 4 }, (_, index) => [index % 100, 50])
    const lying = await handle(placeRequest(placeId, { lines: [{ ...line, points }] }, { 'Content-Length': '10' }), env)
    expect(lying.status).toBe(413)
    expect(DB.rows('SELECT * FROM notices')).toEqual([])
  })

  it('名前が無い時と、21文字の時は、断る', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    const noName = await handle(placeRequest(placeId, { lines: [line] }, { 'X-Name': '' }), env)
    expect(noName.status).toBe(400)
    expect(await noName.json()).toEqual({ error: 'no_name' })
    const longName = await handle(placeRequest(placeId, { lines: [line] }, { 'X-Name': encodeURIComponent('あ'.repeat(21)) }), env)
    expect(longName.status).toBe(400)
    expect(await longName.json()).toEqual({ error: 'name_too_long' })
    expect(DB.rows('SELECT * FROM notices')).toEqual([])
  })

  it('無い場には、置かない（404）', async () => {
    const { env, DB } = fakeEnv()
    const response = await handle(placeRequest('zzzzzzzzzzzzzzzz', { lines: [line] }), env)
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: 'not_found' })
    expect(DB.rows('SELECT * FROM notices')).toEqual([])
  })

  it('置く（POST）のほかのやり方と、後ろに余分な物が付いた URL は、404', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    for (const method of ['GET', 'PUT', 'DELETE']) {
      expect((await handle(new Request(`https://example.test/api/places/${placeId}/notices`, { method }), env)).status, method).toBe(404)
    }
    const extra = new Request(`https://example.test/api/places/${placeId}/notices/1`, { method: 'POST', body: JSON.stringify({ lines: [line] }), headers: { 'X-Name': 'a' } })
    expect((await handle(extra, env)).status).toBe(404)
  })

  it('表に書けなかった時は、決めた形（500 と failed）で返す', async () => {
    const { env, DB } = fakeEnv()
    const placeId = await newPlace(env)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const prepare = DB.prepare
    DB.prepare = (sql: string) => {
      if (sql.includes('INSERT INTO notices')) throw new Error('表に書けない')
      return prepare(sql)
    }
    const response = await handle(placeRequest(placeId, { lines: [line] }), env)
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({ error: 'failed' })
    logged.mockRestore()
  })
})

describe('「直す!」を付ける・外す（PUT /api/places/:placeId/notices/:number/fix）', () => {
  const fixRequest = (placeId: string, number: number | string, body: unknown, name = '別の人') => {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    return new Request(`https://example.test/api/places/${placeId}/notices/${number}/fix`, {
      method: 'PUT',
      body: text,
      headers: { 'Content-Type': 'application/json', ...(name ? { 'X-Name': encodeURIComponent(name) } : {}) },
    })
  }
  const placeWithNotice = async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    await handle(placeRequest(placeId, { lines: [line] }), env)
    return { env, placeId }
  }

  it('置いたばかりの気づきは、「直す!」が付いていない', async () => {
    const { env, placeId } = await placeWithNotice()
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ number: 1, fixed: false }])
  })

  it('付けると付き、外すと外れる。場を読み直しても、そのまま', async () => {
    const { env, placeId } = await placeWithNotice()
    const on = await handle(fixRequest(placeId, 1, { fixed: true }), env)
    expect(on.status).toBe(200)
    expect(await on.json()).toMatchObject({ number: 1, fixed: true })
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ number: 1, fixed: true }])

    const off = await handle(fixRequest(placeId, 1, { fixed: false }), env)
    expect(await off.json()).toMatchObject({ number: 1, fixed: false })
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ number: 1, fixed: false }])
  })

  it('明かりが消えている気づきに付けても、明かりは点かない（AT-5）。外しても、点いた明かりは消えない', async () => {
    const { env, placeId } = await placeWithNotice()
    expect(await (await handle(fixRequest(placeId, 1, { fixed: true }), env)).json()).toMatchObject({ fixed: true, lit: false })
    await handle(new Request(`https://example.test/api/places/${placeId}/notices/1/bangs`, { method: 'POST', headers: { 'X-Name': encodeURIComponent('足す人') } }), env)
    expect(await (await handle(fixRequest(placeId, 1, { fixed: false }), env)).json()).toMatchObject({ fixed: false, lit: true })
  })

  it('気づきを置いた人とは別の名前の人も、付けられる。答えが無くても、確かめずに付く', async () => {
    const { env, placeId } = await placeWithNotice()
    const response = await handle(fixRequest(placeId, 1, { fixed: true }, 'まったく別の人'), env)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ fixed: true, createdBy: '見る人' })
  })

  it('名前が無い時、形が違う時、無い気づきの時は、断る', async () => {
    const { env, placeId } = await placeWithNotice()
    const cases: [Request, number, string][] = [
      [fixRequest(placeId, 1, { fixed: true }, ''), 400, 'no_name'],
      [fixRequest(placeId, 1, { fixed: 'yes' }), 400, 'bad_fix'],
      [fixRequest(placeId, 1, { lit: true }), 400, 'bad_fix'],
      [fixRequest(placeId, 1, 'not json'), 400, 'bad_fix'],
      [fixRequest(placeId, 2, { fixed: true }), 404, 'not_found'],
      [fixRequest('no-such-place', 1, { fixed: true }), 404, 'not_found'],
    ]
    for (const [request, status, error] of cases) {
      const response = await handle(request, env)
      expect(response.status, error).toBe(status)
      expect(await response.json()).toEqual({ error })
    }
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ fixed: false }])
  })

  it('PUT のほかの送り方と、番号でない所は、受け付けない。明かりを手で変える受け口（/light）は無い', async () => {
    const { env, placeId } = await placeWithNotice()
    const get = await handle(new Request(`https://example.test/api/places/${placeId}/notices/1/fix`), env)
    expect(get.status).toBe(404)
    const bad = await handle(fixRequest(placeId, 'abc', { fixed: true }), env)
    expect(bad.status).toBe(404)
    const light = await handle(
      new Request(`https://example.test/api/places/${placeId}/notices/1/light`, { method: 'PUT', body: JSON.stringify({ lit: true }), headers: { 'X-Name': 'a' } }),
      env,
    )
    expect(light.status).toBe(404)
  })

  it('6版より前に、明かりを点けた気づき（表の lit が 1）は、「直す!」が付いた物として出る。明かりは「!」の数から決め直す（AT-10）', async () => {
    const { env, placeId } = await placeWithNotice()
    await env.DB.prepare('UPDATE notices SET lit = 1 WHERE place_id = ?').bind(placeId).run()
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ number: 1, fixed: true, lit: false, bangs: 1 }])
  })
})

describe('明かり（決まり「明かり」）', () => {
  it('置いたばかりの気づきは消えていて（「!」の数 1）、「!」が足されて 2 以上になると点く。点いた明かりは、消えない', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const placed = await handle(placeRequest(placeId, { lines: [line] }), env)
    expect(await placed.json()).toMatchObject({ bangs: 1, lit: false })
    const bang = (name: string) =>
      handle(new Request(`https://example.test/api/places/${placeId}/notices/1/bangs`, { method: 'POST', headers: { 'X-Name': encodeURIComponent(name) } }), env)
    expect(await (await bang('Aさん')).json()).toMatchObject({ bangs: 2, lit: true })
    expect(await (await bang('Bさん')).json()).toMatchObject({ bangs: 3, lit: true })
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ bangs: 3, lit: true, fixed: false }])
  })
})

describe('「!」を足す（POST /api/places/:placeId/notices/:number/bangs）', () => {
  const bangRequest = (placeId: string, number: number | string, name = '別の人') =>
    new Request(`https://example.test/api/places/${placeId}/notices/${number}/bangs`, {
      method: 'POST',
      headers: name ? { 'X-Name': encodeURIComponent(name) } : {},
    })
  const placeWithNotice = async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const placed = await handle(placeRequest(placeId, { lines: [line] }), env)
    return { env, placeId, placed: (await placed.json()) as { bangs: number } }
  }

  it('置いたばかりの気づきの「!」の数は 1（置いた時の返事も、場を読んだ時も）', async () => {
    const { env, placeId, placed } = await placeWithNotice()
    expect(placed.bangs).toBe(1)
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ number: 1, bangs: 1 }])
  })

  it('ほかの人が足すと、1増える。場を読み直しても、そのまま', async () => {
    const { env, placeId } = await placeWithNotice()
    const response = await handle(bangRequest(placeId, 1), env)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ number: 1, bangs: 2 })
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ number: 1, bangs: 2 }])
  })

  it('同じ名前の人が、もう一度押しても、増えない。別の名前の人なら、増える', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(bangRequest(placeId, 1, 'Aさん'), env)
    const again = await handle(bangRequest(placeId, 1, 'Aさん'), env)
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ bangs: 2 })
    const other = await handle(bangRequest(placeId, 1, 'Bさん'), env)
    expect(await other.json()).toMatchObject({ bangs: 3 })
  })

  it('気づきを置いた人も、1つ足せる（2 になる）', async () => {
    const { env, placeId } = await placeWithNotice()
    const response = await handle(bangRequest(placeId, 1, '見る人'), env)
    expect(await response.json()).toMatchObject({ createdBy: '見る人', bangs: 2 })
  })

  it('「直す!」を変えた時の返事にも、「!」の数が入る', async () => {
    const { env, placeId } = await placeWithNotice()
    await handle(bangRequest(placeId, 1), env)
    const light = await handle(
      new Request(`https://example.test/api/places/${placeId}/notices/1/fix`, {
        method: 'PUT',
        body: JSON.stringify({ fixed: true }),
        headers: { 'Content-Type': 'application/json', 'X-Name': encodeURIComponent('別の人') },
      }),
      env,
    )
    expect(await light.json()).toMatchObject({ fixed: true, lit: true, bangs: 2 })
  })

  it('名前が無い時、無い気づきの時は、断る。POST のほかの送り方と、番号でない所は、受け付けない', async () => {
    const { env, placeId } = await placeWithNotice()
    const cases: [Request, number, string][] = [
      [bangRequest(placeId, 1, ''), 400, 'no_name'],
      [bangRequest(placeId, 1, 'あ'.repeat(21)), 400, 'name_too_long'],
      [bangRequest(placeId, 2), 404, 'not_found'],
      [bangRequest('no-such-place', 1), 404, 'not_found'],
      [bangRequest(placeId, 'abc'), 404, 'not_found'],
      [new Request(`https://example.test/api/places/${placeId}/notices/1/bangs`), 404, 'not_found'],
    ]
    for (const [request, status, error] of cases) {
      const response = await handle(request, env)
      expect(response.status, error).toBe(status)
      expect(await response.json()).toEqual({ error })
    }
    expect((await readPlace(env, placeId)).notices).toMatchObject([{ bangs: 1 }])
  })
})
