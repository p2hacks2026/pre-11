import { afterEach, describe, expect, it, vi } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「残る」。場と、中の版、気づき、答え、履歴は、日が変わっても、開き直すと出る。消える期限を置かない。
// 置いた物を消す受け口は、置かない。

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const png2 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 4, 5, 6])
const line = { color: '#e53935', width: 2, points: [[10, 20], [30, 40]] }
const base = 'https://example.test/api/places'
type Env = ReturnType<typeof fakeEnv>['env']

const upload = (path: string, body: Uint8Array) =>
  new Request(`${base}${path}`, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'image/png', 'Content-Length': String(body.byteLength), 'X-File-Name': 'a.png', 'X-Name': encodeURIComponent('作る人') },
  })
const json = (path: string, method: string, body: unknown, name = '見る人') => {
  const text = JSON.stringify(body)
  return new Request(`${base}${path}`, {
    method,
    body: text,
    headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent(name) },
  })
}
const read = async (env: Env, path: string) => (await handle(new Request(`${base}${path}`), env)).json()

/** 場を作り、直した画面を足し、気づきと答えを置き、明かりを点ける。場の番号と合言葉を返す */
async function fill(env: Env): Promise<{ placeId: string; password: string }> {
  const { placeId } = (await (await handle(upload('', png), env)).json()) as { placeId: string }
  expect((await handle(upload(`/${placeId}/versions`, png2), env)).status).toBe(201)
  expect((await handle(json(`/${placeId}/notices`, 'POST', { lines: [line], word: 'ここ' }), env)).status).toBe(201)
  expect((await handle(json(`/${placeId}/notices/1/answers`, 'POST', { lines: [], word: '直しました' }, '作る人'), env)).status).toBe(201)
  expect((await handle(json(`/${placeId}/notices/1/light`, 'PUT', { lit: true }), env)).status).toBe(200)
  const { password } = (await read(env, `/${placeId}`)) as { password: string }
  return { placeId, password }
}

afterEach(() => vi.useRealTimers())

describe('決まり「残る」', () => {
  it('前の日に置いた版、気づき、答え、履歴が、次の日に合言葉で開くと出る', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-09T10:00:00+09:00'))
    const { env } = fakeEnv()
    const { placeId, password } = await fill(env)
    const before = await read(env, `/${placeId}`)
    const historyBefore = await read(env, `/${placeId}/history`)

    // 次の日（さらに、ひと月後も）
    for (const later of ['2026-12-10T10:00:00+09:00', '2027-01-10T10:00:00+09:00']) {
      vi.setSystemTime(new Date(later))
      const opened = await handle(json('/open', 'POST', { password }), env)
      expect(opened.status, later).toBe(200)
      expect(await opened.json()).toEqual({ placeId })
      const place = (await read(env, `/${placeId}`)) as { versions: unknown[]; notices: { lit: boolean; answers: unknown[] }[] }
      expect(place, later).toEqual(before)
      expect(place.versions).toHaveLength(2)
      expect(place.notices).toHaveLength(1)
      expect(place.notices[0].lit).toBe(true)
      expect(place.notices[0].answers).toHaveLength(1)
      expect(await read(env, `/${placeId}/history`), later).toEqual(historyBefore)
      for (const number of [1, 2]) expect((await handle(new Request(`${base}/${placeId}/versions/${number}/file`), env)).status).toBe(200)
    }
  })

  it('置いた物を消す受け口は無い（DELETE は、どこに送っても断られ、何も消えない）', async () => {
    const { env, DB, FILES } = fakeEnv()
    const { placeId } = await fill(env)
    const before = await read(env, `/${placeId}`)
    const files = FILES.files.size
    for (const path of ['', `/${placeId}`, `/${placeId}/versions/2`, `/${placeId}/versions/2/file`, `/${placeId}/notices/1`, `/${placeId}/notices/1/answers`, `/${placeId}/notices/1/answers/1`, `/${placeId}/history`]) {
      const response = await handle(new Request(`${base}${path}`, { method: 'DELETE' }), env)
      expect(response.status, path).toBe(404)
    }
    expect(await read(env, `/${placeId}`)).toEqual(before)
    expect(FILES.files.size).toBe(files)
    expect(DB.rows('SELECT COUNT(*) AS n FROM answers')).toEqual([{ n: 1 }])
  })
})
