import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「残る」（6版）。置いた気づき、ミニスペースの絵、答え、一言、足した版は、消せない。
// 置いた気づきの線と、ミニスペースの絵と、一言は、置いた後に、変えることも足すこともできない。
// 場と、中の版、気づき、答え、履歴は、日が変わっても、開き直すと出る。消える期限は置かない

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const png2 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9])
const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
const sketch = { color: '#1e88e5', width: 4, points: [[0, 0], [50, 75], [100, 100]] }
const answerLine = { color: '#1e88e5', width: 2, points: [[60, 60], [70, 70]] }

type Env = ReturnType<typeof fakeEnv>['env']

const url = (path: string) => `https://example.test${path}`
const get = (path: string) => new Request(url(path))
const upload = (path: string, body: Uint8Array) =>
  new Request(url(path), {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'image/png', 'Content-Length': String(body.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent('作る人') },
  })
const send = (method: string, path: string, body?: unknown) => {
  const text = body === undefined ? undefined : JSON.stringify(body)
  return new Request(url(path), {
    method,
    body: text,
    headers: {
      ...(text === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength) }),
      'X-Name': encodeURIComponent('見る人'),
    },
  })
}
const json = async (response: Response) => (await response.json()) as Record<string, unknown>

/** 場を作り、版を足し、気づき（線・一言・ミニスペースの絵）と答えを置き、「!」を足して、「直す!」を付けた場 */
async function filledPlace(env: Env) {
  const { placeId } = (await json(await handle(upload('/api/places', png), env))) as { placeId: string }
  expect((await handle(upload(`/api/places/${placeId}/versions`, png2), env)).status).toBe(201)
  const base = `/api/places/${placeId}`
  expect((await handle(send('POST', `${base}/notices`, { lines: [line], word: '端が切れている', sketch: [sketch] }), env)).status).toBe(201)
  expect((await handle(send('POST', `${base}/notices/1/answers`, { lines: [answerLine], word: '直します' }), env)).status).toBe(201)
  const bang = await handle(new Request(url(`${base}/notices/1/bangs`), { method: 'POST', headers: { 'X-Name': encodeURIComponent('足す人') } }), env)
  expect(bang.status).toBe(200)
  expect((await handle(send('PUT', `${base}/notices/1/fix`, { fixed: true }), env)).status).toBe(200)
  return { placeId, base }
}

/** 場で読める物の全部（場、履歴、版のファイル） */
async function snapshot(env: Env, placeId: string) {
  const base = `/api/places/${placeId}`
  const place = await json(await handle(get(base), env))
  const history = await json(await handle(get(`${base}/history`), env))
  const files = await Promise.all([1, 2].map(async (number) => [...new Uint8Array(await (await handle(get(`${base}/versions/${number}/file`), env)).arrayBuffer())]))
  return { place, history, files }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('置いた物は、消せない・変えられない（決まり「残る」）', () => {
  it('気づき・答え・一言・ミニスペースの絵・版を消す受け口と、置いた後に変える受け口は無い。送っても断られ、何も変わらない', async () => {
    const { env, FILES } = fakeEnv()
    const { placeId, base } = await filledPlace(env)
    const before = await snapshot(env, placeId)
    const filesBefore = new Map(FILES.files)

    const paths = [
      '/api/places',
      base,
      '/api/places/open',
      `${base}/notices`,
      `${base}/notices/1`,
      `${base}/notices/1/answers`,
      `${base}/notices/1/answers/1`,
      `${base}/notices/1/bangs`,
      `${base}/notices/1/fix`,
      `${base}/notices/1/lines`,
      `${base}/notices/1/word`,
      `${base}/notices/1/sketch`,
      `${base}/versions`,
      `${base}/versions/1`,
      `${base}/versions/2/file`,
      `${base}/history`,
    ]
    const change = { lines: [], word: '書き換えた', sketch: [], fixed: false }
    for (const path of paths) {
      for (const method of ['DELETE', 'PUT', 'PATCH']) {
        // 「直す!」を変える PUT だけは、受け口がある（下の試験で、線・絵・一言が変わらない事を見る）
        if (method === 'PUT' && path.endsWith('/fix')) continue
        const response = await handle(send(method, path, method === 'DELETE' ? undefined : change), env)
        expect({ method, path, status: response.status, body: await response.json() }).toEqual({ method, path, status: 404, body: { error: 'not_found' } })
      }
    }
    // 番号の付いた気づき・答え・版に、上から送り直す受け口も無い
    for (const path of [`${base}/notices/1`, `${base}/notices/1/answers/1`, `${base}/versions/1`, `${base}/versions/2/file`]) {
      const response = await handle(send('POST', path, change), env)
      expect({ path, status: response.status }).toEqual({ path, status: 404 })
    }

    expect(await snapshot(env, placeId)).toEqual(before)
    expect(FILES.files).toEqual(filesBefore)
  })

  it('「直す!」を変える受け口に、線・一言・ミニスペースの絵を混ぜて送っても、それらは変わらない', async () => {
    const { env } = fakeEnv()
    const { placeId, base } = await filledPlace(env)
    const response = await handle(send('PUT', `${base}/notices/1/fix`, { fixed: false, lines: [], word: '書き換えた', sketch: [], versionNumber: 1, number: 9 }), env)
    expect(response.status).toBe(200)
    const changed = (await json(response)) as { number: number; lines: unknown; word: string; sketch: unknown; fixed: boolean }
    expect(changed).toMatchObject({ number: 1, lines: [line], word: '端が切れている', sketch: [sketch], fixed: false })
    const { place } = await snapshot(env, placeId)
    expect((place.notices as unknown[])[0]).toMatchObject({ number: 1, lines: [line], word: '端が切れている', sketch: [sketch], versionNumber: 2 })
  })

  it('答えは足せるが、前の答えは、そのまま残る。気づきを置き足しても、前の気づきは、そのまま残る', async () => {
    const { env } = fakeEnv()
    const { placeId, base } = await filledPlace(env)
    const before = (await snapshot(env, placeId)).place.notices as { answers: unknown[] }[]
    expect((await handle(send('POST', `${base}/notices/1/answers`, { lines: [], word: '二つ目' }), env)).status).toBe(201)
    expect((await handle(send('POST', `${base}/notices`, { lines: [line], word: '別の気づき' }), env)).status).toBe(201)
    const after = (await snapshot(env, placeId)).place.notices as { number: number; answers: unknown[] }[]
    expect(after.map((notice) => notice.number)).toEqual([1, 2])
    expect(after[0].answers.slice(0, 1)).toEqual(before[0].answers)
    expect(after[0].answers).toHaveLength(2)
    expect({ ...after[0], answers: [] }).toEqual({ ...before[0], answers: [] })
  })

  it('「直す!」が付いた後も、気づきは、場を読むと、線・印の場所（出ている版）・一言・絵と一緒に返る', async () => {
    const { env } = fakeEnv()
    const { placeId } = await filledPlace(env)
    const { place } = await snapshot(env, placeId)
    expect(place.notices).toHaveLength(1)
    expect((place.notices as unknown[])[0]).toMatchObject({
      fixed: true,
      lines: [line],
      word: '端が切れている',
      sketch: [sketch],
      appearances: [{ versionNumber: 2 }],
    })
  })
})

describe('日が変わっても、開き直すと出る（決まり「残る」）', () => {
  it('作った次の日にも、1年後にも、合言葉で開き直すと、版・気づき・答え・履歴・版のファイルが、前と同じに出る（手元の時計を進めて確かめる）', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T23:50:00+09:00'))
    const { env } = fakeEnv()
    const { placeId } = await filledPlace(env)
    const before = await snapshot(env, placeId)
    const password = before.place.password as string

    for (const later of ['2026-12-11T00:10:00+09:00', '2027-12-11T09:00:00+09:00']) {
      vi.setSystemTime(new Date(later))
      const opened = await handle(send('POST', '/api/places/open', { password: password.toUpperCase() }), env)
      expect(opened.status).toBe(200)
      expect(await opened.json()).toEqual({ placeId })
      const now = await snapshot(env, placeId)
      expect(now).toEqual(before)
      expect((now.place.versions as unknown[]).length).toBe(2)
      expect((now.history.rows as unknown[]).length).toBe(6)
    }
  })

  it('D1 の表には、消える期限も、行を消す仕掛け（トリガー）も無い。場・版・気づき・答え・「!」・履歴を消す文も、Worker に無い', () => {
    const migrations = readdirSync('migrations')
      .filter((name) => name.endsWith('.sql'))
      .map((name) => readFileSync(`migrations/${name}`, 'utf8').replace(/--.*$/gm, ''))
      .join('\n')
    expect(migrations).not.toMatch(/\bTRIGGER\b/i)
    expect(migrations).not.toMatch(/\bDELETE\b/i)
    // 期限の列は、GitHub でログインした印（github_logins）にだけある。置いた物の表には無い
    const expiring = [...migrations.matchAll(/CREATE TABLE\s+(\w+)\s*\(([^;]*?)\);/gi)].filter(([, , body]) => /expire|ttl/i.test(body)).map(([, table]) => table)
    expect(expiring).toEqual(['github_logins'])

    const sources = readdirSync('worker')
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .map((name) => readFileSync(`worker/${name}`, 'utf8'))
      .join('\n')
    expect([...sources.matchAll(/DELETE FROM\s+(\w+)/gi)].map(([, table]) => table)).toEqual(['github_logins'])
    // 書き換えるのは、「直す!」の列（表の名前は lit）だけ
    expect([...sources.matchAll(/UPDATE\s+(\w+)\s+SET\s+(\w+)/gi)].map(([, table, column]) => `${table}.${column}`)).toEqual(['notices.lit'])
    expect(sources).not.toMatch(/INSERT OR REPLACE|ON CONFLICT|REPLACE INTO/i)
  })

  it('R2 に置く時に、消える期限を付けない。R2 のファイルを消すのは、版にならなかった（断った・失敗した）ファイルを片付ける時だけ', async () => {
    const { env, FILES } = fakeEnv()
    const put = vi.spyOn(FILES, 'put')
    const remove = vi.spyOn(FILES, 'delete')
    await filledPlace(env)
    expect(put).toHaveBeenCalledTimes(2)
    for (const [, , options] of put.mock.calls) expect(Object.keys(options ?? {})).toEqual(['httpMetadata'])
    expect(remove).not.toHaveBeenCalled()
    expect(FILES.files.size).toBe(2)
  })
})
