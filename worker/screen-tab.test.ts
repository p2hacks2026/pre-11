import { describe, expect, it } from 'vitest'
import { handle } from './index.ts'
import { fakeEnv } from './testing/fakes.ts'

// 決まり「移った先の画面」の、GitHub の出どころが無い版（Kotlin の版と、ふつうの HTML の版）の、Worker の側。
// 移った先のタブは、X-Screen（画面の path）と、元のタブの場 X-From-Place と、同じ path の X-File-Name で作る。

const html = new TextEncoder().encode('<!doctype html><p>画面</p><script>/* 移ったら親へ知らせる */</script>')
const other = new TextEncoder().encode('<!doctype html><p>ちがう画面</p><script>/* 移ったら親へ知らせる */</script>')
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])
const base = 'https://example.test/api/places'
type Env = ReturnType<typeof fakeEnv>['env']
type Read = {
  versions: { number: number; kind: string; screen?: string; github?: unknown }[]
  tabs: { placeId: string; fileName: string; screen?: string; screenOf?: string; app?: unknown }[]
}

function upload(path: string, body: Uint8Array, headers: Record<string, string> = {}, type = 'text/html') {
  return new Request(`https://example.test${path}`, {
    method: 'POST',
    body: body as BodyInit,
    headers: { 'Content-Type': type, 'Content-Length': String(body.byteLength), 'X-File-Name': encodeURIComponent('画面.html'), 'X-Name': encodeURIComponent('作る人'), 'X-Html-Width': 'phone', ...headers },
  })
}
async function newPlace(env: Env, body: Uint8Array = html, type = 'text/html'): Promise<string> {
  const response = await handle(upload('/api/places', body, {}, type), env)
  expect(response.status).toBe(201)
  return ((await response.json()) as { placeId: string }).placeId
}
const screenHeaders = (from: string, path: string, extra: Record<string, string> = {}) => ({ 'X-Screen': encodeURIComponent(path), 'X-From-Place': from, 'X-File-Name': encodeURIComponent(path), ...extra })
const makeTab = (env: Env, from: string, path: string, body: Uint8Array = html, extra: Record<string, string> = {}) => handle(upload('/api/places', body, screenHeaders(from, path, extra)), env)
async function read(env: Env, placeId: string): Promise<Read> {
  return (await (await handle(new Request(`${base}/${placeId}`), env)).json()) as Read
}
const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error

const line = { color: '#e53935', width: 2, points: [[10, 20], [10, 20]] }
async function withNotice(env: Env, placeId: string) {
  const text = JSON.stringify({ lines: [line], word: 'ここ' })
  const response = await handle(
    new Request(`${base}/${placeId}/notices`, { method: 'POST', body: text, headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent('見る人') } }),
    env,
  )
  expect(response.status).toBe(201)
}
const solve = (env: Env, placeId: string, body: Uint8Array, type: string) =>
  handle(upload(`/api/places/${placeId}/versions`, body, { 'X-Solve': '1', 'X-Base-Version': '1' }, type), env)


describe('GitHub の出どころが無い、移った先の画面のタブを作る（X-Screen）', () => {
  it('AT-1 元の版と同じ HTML なら、作れる。タブに screen と screenOf、版に screen が付く', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    const response = await makeTab(env, a, '/cart')
    expect(response.status).toBe(201)
    const { placeId: b } = (await response.json()) as { placeId: string }
    const place = await read(env, b)
    expect(place.versions).toHaveLength(1)
    expect(place.versions[0]).toMatchObject({ number: 1, kind: 'html', screen: '/cart' })
    expect(place.versions[0].github).toBeUndefined()
    // タブは、元の場とつながる。元のタブには screen も screenOf も無い。移った先には、screen と screenOf（元のタブ）が付く。app は付かない
    const tabs = place.tabs
    expect(tabs.map((tab) => tab.placeId)).toEqual([a, b])
    expect(tabs[0]).not.toHaveProperty('screen')
    expect(tabs[0]).not.toHaveProperty('screenOf')
    expect(tabs[1]).toMatchObject({ placeId: b, fileName: '/cart', screen: '/cart', screenOf: a })
    expect(tabs[1]).not.toHaveProperty('app')
    // どの場から読んでも、同じタブ
    expect((await read(env, a)).tabs).toEqual(tabs)
  })

  it('移った先のタブから、もう一度作っても、元のタブは、いつも最初の画面のタブを指す', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    const b = ((await (await makeTab(env, a, '/cart')).json()) as { placeId: string }).placeId
    const c = ((await (await makeTab(env, b, '/pay')).json()) as { placeId: string }).placeId
    const tabs = (await read(env, c)).tabs
    expect(tabs.map((tab) => [tab.placeId, tab.screen ?? null, tab.screenOf ?? null])).toEqual([[a, null, null], [b, '/cart', a], [c, '/pay', a]])
  })

  it('X-Base-Version で選んだ版と比べる（いちばん新しい版でなく、見ていた版でも作れる）', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    await withNotice(env, a)
    // 2版目は、中身の違う HTML
    expect((await handle(upload(`/api/places/${a}/versions`, other, { 'X-Solve': '1', 'X-Base-Version': '1' }), env)).status).toBe(201)
    // 版を指さない時は、いちばん新しい版（2版目）と比べる。1版目の HTML は、大きさが違うので断られる
    expect((await makeTab(env, a, '/cart', html)).status).toBe(400)
    expect((await makeTab(env, a, '/cart', other)).status).toBe(201)
    // 1版目を指せば、1版目の HTML で作れる。2版目の HTML は断られる
    expect((await makeTab(env, a, '/cart', html, { 'X-Base-Version': '1' })).status).toBe(201)
    expect((await makeTab(env, a, '/cart', other, { 'X-Base-Version': '1' })).status).toBe(400)
    // 版の番号の形が違う時は断る
    for (const version of ['0', 'x', '1.5', '-1']) expect((await makeTab(env, a, '/cart', html, { 'X-Base-Version': version })).status, version).toBe(400)
  })

  it('AT-2 中身の違う HTML（大きさは同じ）は 400 と bad_build。場は増えない', async () => {
    const { env, DB, FILES } = fakeEnv()
    const a = await newPlace(env)
    const same = new TextEncoder().encode('<!doctype html><p>画面</p><script>/* 移ったら親へ知らせる */</script>'.replace('画面', '違う'))
    expect(same.byteLength).toBe(html.byteLength)
    const response = await makeTab(env, a, '/cart', same)
    expect(response.status).toBe(400)
    expect(await errorOf(response)).toBe('bad_build')
    expect(DB.rows('SELECT id FROM places')).toHaveLength(1)
    // 置いたファイルは片付く（元の場の1つだけが残る）
    expect(FILES.files.size).toBe(1)
  })

  it('大きさの違う HTML は 400 と bad_source', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    const response = await makeTab(env, a, '/cart', other)
    expect(response.status).toBe(400)
    expect(await errorOf(response)).toBe('bad_source')
  })

  it('AT-3 元の版が画像の場は、400 と bad_source', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env, png, 'image/png')
    const response = await makeTab(env, a, '/cart', png)
    expect(response.status).toBe(400)
    expect(await errorOf(response)).toBe('bad_source')
  })

  it('AT-3 path の形が違う時、X-File-Name が path と違う時、元の場が無い時は断る', async () => {
    const { env, DB } = fakeEnv()
    const a = await newPlace(env)
    for (const path of ['cart', '/a/../b', '//evil', '/a?x=1', '/a#b', '/a b']) {
      const response = await makeTab(env, a, path)
      expect(response.status, path).toBe(400)
      expect(await errorOf(response), path).toBe('bad_source')
    }
    const wrongName = await handle(upload('/api/places', html, { ...screenHeaders(a, '/cart'), 'X-File-Name': encodeURIComponent('/pay') }), env)
    expect(await errorOf(wrongName)).toBe('bad_source')
    const noFrom = await handle(upload('/api/places', html, { 'X-Screen': encodeURIComponent('/cart'), 'X-File-Name': encodeURIComponent('/cart') }), env)
    expect(await errorOf(noFrom)).toBe('bad_source')
    const missing = await makeTab(env, 'zzzzzzzzzzzzzzzz', '/cart')
    expect(missing.status).toBe(400)
    expect(await errorOf(missing)).toBe('bad_from')
    expect(DB.rows('SELECT id FROM places')).toHaveLength(1)
  })

  it('GitHub の出どころの印（X-Github-*）と一緒には送れない', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    for (const extra of [
      { 'X-Github-Repo': 'o/r', 'X-Github-Branch': 'main', 'X-Github-Path': '/' },
      { 'X-Github-Screen': encodeURIComponent('/cart') },
      { 'X-Github-Build': 'abc' },
    ] as Record<string, string>[]) {
      const response = await makeTab(env, a, '/cart', html, extra)
      expect(response.status).toBe(400)
      expect(await errorOf(response)).toBe('bad_source')
    }
  })

  it('元の版が Web のアプリの版（github_commit がある）の時は、X-Screen は 400 と bad_source', async () => {
    const { env, DB } = fakeEnv()
    const a = await newPlace(env)
    DB.run("UPDATE versions SET github_repo = 'o/r', github_branch = 'main', github_path = '/', github_sha = 'abc', github_commit = 'def'")
    const response = await makeTab(env, a, '/cart')
    expect(response.status).toBe(400)
    expect(await errorOf(response)).toBe('bad_source')
  })
})

describe('Web のアプリのタブ', () => {
  it('1つ目の版が Web のアプリの版のタブは、端末の HTML を足した後でも、X-Screen の道では作れない（400 と bad_source）', async () => {
    const { env, DB } = fakeEnv()
    const a = await newPlace(env)
    DB.run("UPDATE versions SET github_repo = 'o/r', github_branch = 'main', github_path = '/', github_sha = 'abc', github_commit = 'def'")
    const text = JSON.stringify({ lines: [{ color: '#e53935', width: 2, points: [[10, 20], [10, 20]] }], word: 'ここ' })
    await handle(new Request(`${base}/${a}/notices`, { method: 'POST', body: text, headers: { 'Content-Type': 'application/json', 'Content-Length': String(new TextEncoder().encode(text).byteLength), 'X-Name': encodeURIComponent('見る人') } }), env)
    // 端末の HTML を足す（2版目は、GitHub の出どころ無し）
    expect((await handle(upload(`/api/places/${a}/versions`, other, { 'X-Solve': '1', 'X-Base-Version': '1' }), env)).status).toBe(201)
    const response = await makeTab(env, a, '/cart', other)
    expect(response.status).toBe(400)
    expect(await errorOf(response)).toBe('bad_source')
  })
})

describe('移った先のタブに、解決で版を足す', () => {
  it('AT-4 HTML の版を足すと、新しい版にも、画面の path が付き、タブは元のタブのまま', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    const b = ((await (await makeTab(env, a, '/cart')).json()) as { placeId: string }).placeId
    await withNotice(env, b)
    const response = await solve(env, b, other, 'text/html')
    expect(response.status).toBe(201)
    const place = await read(env, b)
    expect(place.versions.map((version) => [version.number, version.screen ?? null])).toEqual([[1, '/cart'], [2, '/cart']])
    expect(place.tabs.find((tab) => tab.placeId === b)).toMatchObject({ screen: '/cart', screenOf: a })
  })

  it('画像の版を足した時は、引き継がない', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    const b = ((await (await makeTab(env, a, '/cart')).json()) as { placeId: string }).placeId
    await withNotice(env, b)
    expect((await solve(env, b, png, 'image/png')).status).toBe(201)
    const place = await read(env, b)
    expect(place.versions[1]).toMatchObject({ number: 2, kind: 'image' })
    expect(place.versions[1]).not.toHaveProperty('screen')
  })

  it('画像の版をはさんでも、HTML の版を足せば、path を引き継ぐ（タブの1つ目の版から引き継ぐ）', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    const b = ((await (await makeTab(env, a, '/cart')).json()) as { placeId: string }).placeId
    await withNotice(env, b)
    await withNotice(env, b)
    expect((await solve(env, b, png, 'image/png')).status).toBe(201)
    const response = await handle(upload(`/api/places/${b}/versions`, other, { 'X-Solve': '2', 'X-Base-Version': '2' }), env)
    expect(response.status).toBe(201)
    const place = await read(env, b)
    expect(place.versions.map((version) => [version.number, version.kind, version.screen ?? null])).toEqual([[1, 'html', '/cart'], [2, 'image', null], [3, 'html', '/cart']])
  })

  it('元のタブ（最初の画面のタブ）に版を足しても、画面の path は付かない', async () => {
    const { env } = fakeEnv()
    const a = await newPlace(env)
    await withNotice(env, a)
    expect((await solve(env, a, other, 'text/html')).status).toBe(201)
    const place = await read(env, a)
    expect(place.versions[1]).not.toHaveProperty('screen')
    expect(place.tabs[0]).not.toHaveProperty('screenOf')
  })
})
