import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「残る」（6版）。置いた気づき、ミニスペースの絵、答え、一言、足した版は、消せない。
// 置いた気づきの線と、ミニスペースの絵と、一言は、置いた後に、変えることも足すこともできない。
// 場と、中の版、気づき、答え、履歴は、日が変わっても、開き直すと出る。消える期限は置かない

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const png2 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9])
const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
const sketch = { color: '#1e88e5', width: 4, points: [[0, 0], [50, 75], [100, 100]] }

type Env = ReturnType<typeof fakeEnv>['env']

const url = (path: string) => `https://example.test${path}`
const get = (path: string) => new Request(url(path))
const upload = (path: string, body: Uint8Array, headers: Record<string, string> = {}) =>
  new Request(url(path), {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'image/png', 'Content-Length': String(body.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent('作る人'), ...headers },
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

/** 場を作り、気づき（線・一言・ミニスペースの絵）を置き、版を足し、答えを置き、「!」を足した場。番号 2 は、版を足す時に解決にする気づき */
async function filledPlace(env: Env) {
  const { placeId } = (await json(await handle(upload('/api/places', png), env))) as { placeId: string }
  const base = `/api/places/${placeId}`
  expect((await handle(send('POST', `${base}/notices`, { lines: [line], word: '端が切れている', sketch: [sketch] }), env)).status).toBe(201)
  expect((await handle(upload(`${base}/versions`, png2, solving(env, placeId)), env)).status).toBe(201)
  expect((await handle(send('POST', `${base}/notices/1/answers`, { word: '直します' }), env)).status).toBe(201)
  const bang = await handle(new Request(url(`${base}/notices/1/bangs`), { method: 'POST', headers: { 'X-Name': encodeURIComponent('足す人') } }), env)
  expect(bang.status).toBe(200)
  return { placeId, base }
}

/** 場で読める物の全部（場、履歴、版のファイル）。どれも読める（200）事も、ここで確かめる */
async function snapshot(env: Env, placeId: string) {
  const base = `/api/places/${placeId}`
  const read = async (path: string) => {
    const response = await handle(get(path), env)
    expect({ path, status: response.status }).toEqual({ path, status: 200 })
    return response
  }
  const place = await json(await read(base))
  const history = await json(await read(`${base}/history`))
  const files = await Promise.all([1, 2].map(async (number) => [...new Uint8Array(await (await read(`${base}/versions/${number}/file`)).arrayBuffer())]))
  // 版のファイルは、送った物そのもの（断った返事を、ファイルとして比べないように）
  expect(files).toEqual([[...png], [...png2]])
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
        const response = await handle(send(method, path, method === 'DELETE' ? undefined : change), env)
        // 「たしかに」の取り消しだけは受け付ける。押した人とは違う名前なので、履歴を含め何も変わらない。
        if (path === `${base}/notices/1/bangs` && method === 'DELETE') {
          expect(response.status).toBe(200)
          expect(await response.json()).toMatchObject({ again: true, bangNames: ['足す人'] })
          continue
        }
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

  it('答えは足せるが、前の答えは、そのまま残る。気づきを置き足しても、前の気づきは、そのまま残る', async () => {
    const { env } = fakeEnv()
    const { placeId, base } = await filledPlace(env)
    const before = (await snapshot(env, placeId)).place.notices as { answers: unknown[] }[]
    expect((await handle(send('POST', `${base}/notices/1/answers`, { word: '二つ目' }), env)).status).toBe(201)
    expect((await handle(send('POST', `${base}/notices`, { lines: [line], word: '別の気づき' }), env)).status).toBe(201)
    const after = (await snapshot(env, placeId)).place.notices as { number: number; answers: unknown[] }[]
    expect(after.map((notice) => notice.number)).toEqual([1, 2, 3])
    expect(after[0].answers.slice(0, 1)).toEqual(before[0].answers)
    expect(after[0].answers).toHaveLength(2)
    expect({ ...after[0], answers: [] }).toEqual({ ...before[0], answers: [] })
  })

  it('解決した後も、気づきは、場を読むと、線・印の場所（出ている版）・一言・絵と一緒に返る', async () => {
    const { env } = fakeEnv()
    const { placeId, base } = await filledPlace(env)
    expect((await handle(upload(`${base}/versions`, png, { 'X-Solve': '1', 'X-Base-Version': '2' }), env)).status).toBe(201)
    const { place } = await snapshot(env, placeId)
    expect(place.notices).toHaveLength(2)
    expect((place.notices as unknown[])[0]).toMatchObject({
      fixed: true,
      lines: [line],
      word: '端が切れている',
      sketch: [sketch],
      appearances: [{ versionNumber: 1 }, { versionNumber: 2 }],
    })
  })
})

describe('日が変わっても、開き直すと出る（決まり「残る」）', () => {
  // 手元の時計を進めて、時刻で消す・隠す処理が Worker に無い事を見る（置き場所の D1・R2 の設定は、ここでは見られない）
  it('時計を次の日と1年後に進めても、合言葉で開き直すと、版・気づき・答え・履歴・版のファイルが、前と同じに出る', async () => {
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

  it('D1 の、置いた物の表（場・版・気づき・答え・「!」・履歴）には、消える期限が無く、消せるのは本人の「たしかに」だけ。Worker が書き換えるのは、解決の列（「直す!」の列と、解決した版と人）と、ミニメモに線を足す所と、「取り組み中」の札と、「取り下げた」印だけ', () => {
    const migrations = readdirSync('migrations')
      .filter((name) => name.endsWith('.sql'))
      .map((name) => readFileSync(`migrations/${name}`, 'utf8').replace(/--.*$/gm, ''))
      .join('\n')
    // 置いた物の表は、GitHub でログインした印（github_logins。期限が来たら消してよい）と、組み立ての結果（builds。仕様書で7日残して消す。版になった HTML は、版の側に残る）と、くらめちゃんの提案の回数（suggestion_requests。時刻と印だけで、1時間で消す）のほかの、全部の表
    const tables = [...migrations.matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+(\w+)/gi)].map(([, table]) => table)
    const kept = tables.filter((table) => !['github_logins', 'builds', 'suggestion_requests'].includes(table))
    expect(kept).toEqual(expect.arrayContaining(['places', 'versions', 'notices']))
    const keptPattern = kept.join('|')

    // 期限の列は、置いた物の表には無い（後から ALTER TABLE で足した列も見る）
    const expiring = migrations
      .split(';')
      .filter((statement) => /expire|ttl/i.test(statement))
      .map((statement) => /(?:CREATE TABLE(?: IF NOT EXISTS)?|ALTER TABLE|ON)\s+(\w+)/i.exec(statement)?.[1] ?? statement.trim())
    expect(expiring.filter((table) => !tables.includes(table) || kept.includes(table))).toEqual([])

    // 反応を取り消す文は、場・気づき・名前をすべて指定する1か所だけ。ほかの行は消せない。
    const sources = readdirSync('worker', { recursive: true, encoding: 'utf8' })
      .map((name) => name.replaceAll('\\', '/'))
      .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts') && !name.startsWith('testing/'))
      .map((name) => readFileSync(`worker/${name}`, 'utf8'))
      .join('\n')
    for (const [where, text] of [['migrations', migrations], ['worker', sources]]) {
      const removing = new RegExp(`(?:DELETE\\s+FROM|DROP\\s+TABLE(?:\\s+IF\\s+EXISTS)?|REPLACE\\s+INTO|INSERT\\s+OR\\s+REPLACE\\s+INTO)\\s+(?:${keptPattern})\\b`, 'gi')
      expect([...text.matchAll(removing)].map(([found]) => found)).toEqual(where === 'worker' ? ['DELETE FROM bangs'] : [])
      expect([...text.matchAll(/ON\s+CONFLICT[^;'`]*DO\s+UPDATE/gi)].map(([found]) => `${where}: ${found}`)).toEqual([])
    }
    expect(sources).toContain('DELETE FROM bangs WHERE place_id = ? AND notice_number = ? AND name = ?')
    expect([...migrations.matchAll(new RegExp(`UPDATE\\s+(?:${keptPattern})\\s+SET`, 'gi'))].map(([found]) => found)).toEqual([])
    // Worker が書き換えるのは、解決の列（lit は6版の「直す!」の列）と、ミニメモの絵の列（sketch。決まり「ミニメモ」で、線を足すだけ）と、「取り組み中」の札の列（working_by。決まり「取り組む」で、誰でも外せる）と、「取り下げた」印の列（withdrawn_by。決まり「取り下げる」で、行は消さずに、名前を入れるだけ。元に戻す文は無い）だけ。
    // SET から WHERE の手前までの、全部の列を見る
    const statements = [...sources.matchAll(new RegExp(`UPDATE\\s+(${keptPattern})\\s+SET\\s+([\\s\\S]*?)\\s+WHERE\\b`, 'gi'))]
    const updated = statements.flatMap(([, table, set]) => [...set.matchAll(/(\w+)\s*=/g)].map(([, column]) => `${table}.${column}`))
    expect([...new Set(updated)].sort()).toEqual(['notices.lit', 'notices.sketch', 'notices.solved_by', 'notices.solved_version', 'notices.withdrawn_by', 'notices.working_by'])
    // ミニメモの絵は、今の絵の後ろに、足す線をつなげるだけ（前の線を消したり、入れ替えたりしない）
    const sketchSets = [...sources.matchAll(/UPDATE\s+notices\s+SET\s+sketch\s*=([\s\S]*?)\s+WHERE\b/gi)].map(([, set]) => set.trim())
    expect(sketchSets).toEqual([
      "CASE WHEN json_array_length(sketch) = 0 THEN ?1 ELSE substr(sketch, 1, length(sketch) - 1) || ',' || substr(?1, 2) END",
    ])
    // WHERE の無い UPDATE（上で拾えない形）も、置いた物の表には無い
    const allUpdates = [...sources.matchAll(new RegExp(`UPDATE\\s+(?:${keptPattern})\\s+SET\\b`, 'gi'))].length
    expect(allUpdates).toBe(statements.length)
  })

  it('R2 に置く時に、消える期限を付けない。版を足して、断られた時と、途中で失敗した時は、その時のファイルだけを片付け、前の版のファイルは残る', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { env, DB, FILES } = fakeEnv()
    const put = vi.spyOn(FILES, 'put')
    const { placeId, base } = await filledPlace(env)
    const solve = solving(env, placeId)
    const before = await snapshot(env, placeId)
    expect(FILES.files.size).toBe(2)
    for (const [, , options] of put.mock.calls) expect(Object.keys(options ?? {}).filter((key) => /expir|ttl|lifecycle/i.test(key))).toEqual([])

    // 中身が名乗った種類と違う（PNG と言って PNG でない）時は、断られる
    const notPng = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect((await handle(upload(`${base}/versions`, notPng, solve), env)).status).toBe(415)
    // 版を表に入れる所で失敗した時は、500
    vi.spyOn(DB, 'batch').mockRejectedValueOnce(new Error('表に入れられなかった'))
    expect((await handle(upload(`${base}/versions`, png, solve), env)).status).toBe(500)

    // どちらも、R2 に置いたその時のファイルだけが片付き、前の 2 つの版のファイルは、読める
    expect(put).toHaveBeenCalledTimes(4)
    expect(FILES.files.size).toBe(2)
    expect(await snapshot(env, placeId)).toEqual(before)
  })
})
