import { describe, expect, it } from 'vitest'
import type { HistoryRow } from '../shared/history.ts'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
type Env = ReturnType<typeof fakeEnv>['env']

const base = 'https://example.test/api/places'
const upload = (path: string, name: string) =>
  new Request(`${base}${path}`, {
    method: 'POST',
    body: png,
    headers: { 'Content-Type': 'image/png', 'Content-Length': String(png.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent(name) },
  })
const json = (path: string, method: string, body: unknown, name: string) => {
  const text = JSON.stringify(body)
  return new Request(`${base}${path}`, {
    method,
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) },
  })
}
const named = (path: string, name: string) => new Request(`${base}${path}`, { method: 'POST', headers: { 'X-Name': encodeURIComponent(name) } })

async function newPlace(env: Env): Promise<string> {
  return ((await (await handle(upload('', '作る人'), env)).json()) as { placeId: string }).placeId
}
async function history(env: Env, placeId: string): Promise<HistoryRow[]> {
  const response = await handle(new Request(`${base}/${placeId}/history`), env)
  expect(response.status).toBe(200)
  return ((await response.json()) as { rows: HistoryRow[] }).rows
}
const kinds = (rows: HistoryRow[]) => rows.map((row) => [row.kind, row.noticeNumber, row.versionNumber, row.createdBy])

describe('変更の履歴（GET /api/places/:placeId/history）', () => {
  it('6版より前の「明かりを点けた・消した」の行は、「直す!」を付けた・外した行として読む', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const insert = (kind: string) =>
      env.DB.prepare('INSERT INTO history (place_id, kind, notice_number, version_number, created_at, created_by) VALUES (?, ?, 1, NULL, ?, ?)')
        .bind(placeId, kind, new Date().toISOString(), '前の人')
        .run()
    await insert('light_on')
    await insert('light_off')
    expect(kinds(await history(env, placeId)).slice(0, 2)).toEqual([
      ['fix_removed', 1, null, '前の人'],
      ['fix_added', 1, null, '前の人'],
    ])
  })

  it('場を作ると、「場を作った」の1行が、版の番号 1 と、作った人の名前と、時刻と一緒に残る', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const rows = await history(env, placeId)
    expect(kinds(rows)).toEqual([['place_created', null, 1, '作る人']])
    expect(Number.isNaN(Date.parse(rows[0].createdAt))).toBe(false)
  })

  it('気づきを置き、「直す!」を付け、外すと（AT-7）、その3つが新しい順に、時刻と名前と一緒に残る', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    await handle(json(`/${placeId}/notices/1/fix`, 'PUT', { fixed: true }, '直す人'), env)
    await handle(json(`/${placeId}/notices/1/fix`, 'PUT', { fixed: false }, '見る人'), env)
    const rows = await history(env, placeId)
    expect(kinds(rows)).toEqual([
      ['fix_removed', 1, null, '見る人'],
      ['fix_added', 1, null, '直す人'],
      ['notice_placed', 1, null, '見る人'],
      ['place_created', null, 1, '作る人'],
    ])
    for (const row of rows) expect(Number.isNaN(Date.parse(row.createdAt))).toBe(false)
  })

  it('2つ目の気づきに「直す!」を付けると、その行に、気づきの番号 2 が入る', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    await handle(json(`/${placeId}/notices/2/fix`, 'PUT', { fixed: true }, '直す人'), env)
    expect(kinds(await history(env, placeId))[0]).toEqual(['fix_added', 2, null, '直す人'])
  })

  it('線が無くて置けなかった時は、行は増えない', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    const refused = await handle(json(`/${placeId}/notices`, 'POST', { lines: [] }, '見る人'), env)
    expect(refused.status).toBe(400)
    expect(await history(env, placeId)).toHaveLength(1)
  })

  it('返信を置いた、「たしかに」を足した、直した画面を足した、解決した、も残る', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    await handle(json(`/${placeId}/notices/1/answers`, 'POST', { lines: [], word: '直しました' }, '作る人'), env)
    await handle(named(`/${placeId}/notices/1/bangs`, '別の人'), env)
    const adding = upload(`/${placeId}/versions`, '作る人')
    adding.headers.set('X-Solve', '1')
    adding.headers.set('X-Base-Version', '1')
    expect((await handle(adding, env)).status).toBe(201)
    expect(kinds(await history(env, placeId)).slice(0, 4)).toEqual([
      ['solved', 1, null, '作る人'],
      ['version_added', null, 2, '作る人'],
      ['bang_added', 1, null, '別の人'],
      ['answer_placed', 1, null, '作る人'],
    ])
  })

  it('変わらなかった時（同じ名前の2回目の「!」、同じ「直す!」をもう一度送った時）は、行は増えない', async () => {
    const { env } = fakeEnv()
    const placeId = await newPlace(env)
    await handle(json(`/${placeId}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    await handle(named(`/${placeId}/notices/1/bangs`, '別の人'), env)
    await handle(named(`/${placeId}/notices/1/bangs`, '別の人'), env)
    await handle(json(`/${placeId}/notices/1/fix`, 'PUT', { fixed: false }, '別の人'), env)
    expect(kinds(await history(env, placeId)).map(([kind]) => kind)).toEqual(['bang_added', 'notice_placed', 'place_created'])
  })

  it('無い場は 404。ほかの場の行は、出ない', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    const b = await newPlace(env)
    await handle(json(`/${a}/notices`, 'POST', { lines: [line] }, '見る人'), env)
    expect(await history(env, b)).toHaveLength(1)
    const missing = await handle(new Request(`${base}/no-such-place/history`), env)
    expect(missing.status).toBe(404)
    expect(await missing.json()).toEqual({ error: 'not_found' })
  })
})
