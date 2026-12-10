import { describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「解決」「解決した後」の、Worker の側。POST /api/places/:placeId/versions（本文は修正後の画面。解決にする気づきは X-Solve）

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])
const png2 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 2])
const line = { color: '#e53935', width: 2, points: [[10, 20], [10, 20]] }

const upload = (path: string, body: Uint8Array, name: string, headers: Record<string, string> = {}) =>
  new Request(`https://example.test${path}`, {
    method: 'POST',
    body: body as BodyInit,
    headers: { 'Content-Type': 'image/png', 'Content-Length': String(body.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent(name), ...headers },
  })
const send = (method: string, path: string, body: unknown, name: string) => {
  const text = JSON.stringify(body)
  return new Request(`https://example.test${path}`, {
    method,
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) },
  })
}

type Read = {
  versions: { number: number }[]
  notices: { number: number; fixed: boolean; solvedVersion: number | null; solvedBy: string | null; appearances: { versionNumber: number }[] }[]
}

/** 気づきを count 個置いた場 */
async function newPlace(count = 3, headers: Record<string, string> = {}) {
  const fake = fakeEnv()
  const response = await handle(upload('/api/places', png, '作る人', headers), fake.env)
  const { placeId } = (await response.json()) as { placeId: string }
  const base = `/api/places/${placeId}`
  for (let index = 0; index < count; index++) expect((await handle(send('POST', `${base}/notices`, { lines: [line] }, '見る人'), fake.env)).status).toBe(201)
  const read = async () => (await (await handle(new Request(`https://example.test${base}`), fake.env)).json()) as Read
  const solve = (numbers: string, version = 1, name = '直す人') =>
    handle(upload(`${base}/versions`, png2, name, { 'X-Solve': numbers, 'X-Base-Version': String(version) }), fake.env)
  return { ...fake, placeId, base, read, solve }
}

describe('解決にする（POST /api/places/:placeId/versions と X-Solve）', () => {
  it('解決を取り消す受け口は、無い', async () => {
    const { env, base, read, solve } = await newPlace(1)
    await solve('1')
    for (const method of ['PUT', 'POST', 'DELETE']) {
      expect((await handle(send(method, `${base}/notices/1/fix`, { fixed: false }, '別の人'), env)).status, method).toBe(404)
    }
    expect((await read()).notices[0].fixed).toBe(true)
  })

  it('修正後の画面が新しい版になり、選んだ気づきだけが解決になる。解決した版と人が残る', async () => {
    const { read, solve } = await newPlace()
    const response = await solve('1,3')
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual({ number: 2 })
    const now = await read()
    expect(now.versions.map((version) => version.number)).toEqual([1, 2])
    expect(now.notices.map((notice) => [notice.number, notice.fixed, notice.solvedVersion, notice.solvedBy])).toEqual([
      [1, true, 2, '直す人'],
      [2, false, null, null],
      [3, true, 2, '直す人'],
    ])
    // 解決していない気づきは新しい版にも出る。解決した気づきは出ない
    expect(now.notices.map((notice) => notice.appearances.map((one) => one.versionNumber))).toEqual([[1], [1, 2], [1]])
  })

  it('解決は、変更の履歴に、気づきごとに残る', async () => {
    const { env, base, solve } = await newPlace(2)
    await solve('2,1')
    const { rows } = (await (await handle(new Request(`https://example.test${base}/history`), env)).json()) as {
      rows: { kind: string; noticeNumber: number | null; versionNumber: number | null; createdBy: string }[]
    }
    expect(rows.slice(0, 3).map((row) => [row.kind, row.noticeNumber, row.versionNumber, row.createdBy])).toEqual([
      ['solved', 1, null, '直す人'],
      ['solved', 2, null, '直す人'],
      ['version_added', null, 2, '直す人'],
    ])
  })

  it('解決にする気づきが無い送り方では、版は増えない（400 と no_solve）。ファイルも置かない', async () => {
    const { env, base, FILES, read } = await newPlace()
    for (const headers of [{}, { 'X-Solve': '' }, { 'X-Solve': '  ' }] as Record<string, string>[]) {
      const response = await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Base-Version': '1', ...headers }), env)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: 'no_solve' })
    }
    expect((await read()).versions).toHaveLength(1)
    expect(FILES.files.size).toBe(1)
  })

  it('番号の形が違う、無い気づき、見ていた版が無い時は、400 と bad_solve。何も変わらない', async () => {
    const { env, base, FILES, read } = await newPlace()
    const before = await read()
    const cases: Record<string, string>[] = [
      { 'X-Solve': 'a', 'X-Base-Version': '1' },
      { 'X-Solve': '1,,2', 'X-Base-Version': '1' },
      { 'X-Solve': '0', 'X-Base-Version': '1' },
      { 'X-Solve': '4', 'X-Base-Version': '1' },
      { 'X-Solve': '1,4', 'X-Base-Version': '1' },
      { 'X-Solve': '1' },
      { 'X-Solve': '1', 'X-Base-Version': 'x' },
    ]
    for (const headers of cases) {
      const response = await handle(upload(`${base}/versions`, png2, '直す人', headers), env)
      expect(response.status, JSON.stringify(headers)).toBe(400)
      expect(await response.json()).toEqual({ error: 'bad_solve' })
    }
    expect(await read()).toEqual(before)
    expect(FILES.files.size).toBe(1)
  })

  it('もう解決した気づきや、古い版を見たままの解決は、409 と stale_version。版は増えない', async () => {
    const { read, solve, FILES } = await newPlace()
    await solve('1')
    for (const response of [await solve('2', 1), await solve('1', 2), await solve('1,2', 2)]) {
      expect(response.status).toBe(409)
      expect(await response.json()).toEqual({ error: 'stale_version' })
    }
    expect((await read()).versions).toHaveLength(2)
    expect(FILES.files.size).toBe(2)
  })

  it('途中で失敗した時は、版も解決も残らない（版だけが増える形にならない）', async () => {
    const { env, read, solve, FILES } = await newPlace()
    const before = await read()
    const batch = env.DB.batch.bind(env.DB)
    // 最後の文を壊して、まとめて失敗させる
    env.DB.batch = (async (statements: D1PreparedStatement[]) => batch([...statements, env.DB.prepare('INSERT INTO places (id) VALUES (NULL)')])) as typeof env.DB.batch
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await solve('1')).status).toBe(500)
    error.mockRestore()
    env.DB.batch = batch
    expect(await read()).toEqual(before)
    expect(FILES.files.size).toBe(1)
  })

  it('7版より前に「直す!」を付けた気づきの「解決した人」は、変更の履歴から出る', async () => {
    const { DB, read } = await newPlace(1)
    // 6版の「直す!」を付けた後の形
    DB.run('UPDATE notices SET lit = 1, solved_version = NULL, solved_by = NULL')
    DB.run(`INSERT INTO history (place_id, kind, notice_number, created_at, created_by) SELECT place_id, 'fix_added', 1, '2026-12-09T00:00:00.000Z', '前の人' FROM notices`)
    expect((await read()).notices[0]).toMatchObject({ fixed: true, solvedVersion: null, solvedBy: '前の人' })
  })

  it('Discord の知らせは、返事の後に送る（defer を渡した時）。版の知らせの後に、気づきごとの解決の知らせ', async () => {
    const sent: string[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push((JSON.parse(String(init.body)) as { content: string }).content.split('\n')[0])
      return new Response(null, { status: 204 })
    })
    const { env, base } = await newPlace(2, { 'X-Discord-Webhook': 'https://discord.com/api/webhooks/1/abc' })
    sent.length = 0
    const waiting: Promise<unknown>[] = []
    const response = await handle(upload(`${base}/versions`, png2, '直す人', { 'X-Solve': '1,2', 'X-Base-Version': '1' }), env, {
      waitUntil: (task: Promise<unknown>) => void waiting.push(task),
    })
    expect(response.status).toBe(201)
    expect(waiting).toHaveLength(1)
    await Promise.all(waiting)
    expect(sent).toEqual(['直す人 さんが、直した画面を足しました（版 2）', '直す人 さんが、気づき 1 を解決しました', '直す人 さんが、気づき 2 を解決しました'])
    vi.unstubAllGlobals()
  })
})
