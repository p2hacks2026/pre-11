import { readFileSync, readdirSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALL_AN_HOUR, CHECK_MS, KEEP_MS, PER_DEVICE_AN_HOUR, TIMEOUT_MS, TOO_LARGE } from './builds.ts'
import { handle } from './index.ts'
import { fakeEnv, solving } from './testing/fakes.ts'

// 決まり「Web のアプリの組み立て」の、Worker の側。GitHub（git の入口、Actions の API、成果物の置き場所）は、fetch のまね。

const TOKEN = 'test-build-token'
const text = (value: string) => new TextEncoder().encode(value)
const HTML = '<!doctype html><meta charset="utf-8"><p>組み立てた画面</p>'

/** GitHub Actions の成果物と同じ形の zip（大きさは、中身の後ろの印と目次にだけ書く） */
function zip(name: string, content: Uint8Array): Uint8Array {
  const fileName = text(name)
  const packed = deflateRawSync(content)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0)
  local.writeUInt16LE(8, 6)
  local.writeUInt16LE(8, 8)
  local.writeUInt16LE(fileName.length, 26)
  const descriptor = Buffer.alloc(16)
  descriptor.writeUInt32LE(0x08074b50, 0)
  descriptor.writeUInt32LE(packed.length, 8)
  descriptor.writeUInt32LE(content.length, 12)
  const entry = Buffer.alloc(46)
  entry.writeUInt32LE(0x02014b50, 0)
  entry.writeUInt16LE(8, 8)
  entry.writeUInt16LE(8, 10)
  entry.writeUInt32LE(packed.length, 20)
  entry.writeUInt32LE(content.length, 24)
  entry.writeUInt16LE(fileName.length, 28)
  const body = Buffer.concat([local, fileName, packed, descriptor])
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(46 + fileName.length, 12)
  end.writeUInt32LE(body.length, 16)
  return new Uint8Array(Buffer.concat([body, entry, fileName, end]))
}

function packet(line: string): string {
  return `${(text(line).length + 4).toString(16).padStart(4, '0')}${line}`
}

type Fake = {
  commit: string
  /** 公開でない時は 401 */
  refs: number
  files: string[]
  dispatch: number
  /** 実行の様子。null は、まだ一覧に出ない */
  run: { status: string; conclusion: string | null } | null
  html: string
  log: string
  /** 組み立て用のリポジトリ */
  host: string
}

/** GitHub の代わり */
function stubGithub(over: Partial<Fake> = {}) {
  const fake: Fake = { commit: 'a'.repeat(40), refs: 200, files: ['package.json', 'index.html'], dispatch: 204, run: null, html: HTML, log: '', host: 'p2hacks2026/pre-11', ...over }
  const dispatched: { build_id: string; repo: string; commit: string; path: string }[] = []
  const calls: { url: string; authorization: string | null }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const authorization = new Headers(init.headers).get('Authorization')
    calls.push({ url, authorization })
    if (url.includes('.git/info/refs')) {
      if (fake.refs !== 200) return new Response('', { status: fake.refs })
      const list = [packet('# service=git-upload-pack\n'), '0000', packet(`${fake.commit} refs/heads/main\n`), packet(`${fake.commit} refs/heads/other\n`), '0000']
      return new Response(list.join(''))
    }
    if (url.startsWith('https://raw.githubusercontent.com/')) {
      return new Response(null, { status: fake.files.some((file) => url.endsWith(`/${fake.commit}/${file}`)) ? 200 : 404 })
    }
    const api = url.replace(`https://api.github.com/repos/${fake.host}/actions`, '')
    if (api === '/workflows/build-app.yml/dispatches') {
      if (fake.dispatch < 300) dispatched.push((JSON.parse(String(init.body)) as { inputs: (typeof dispatched)[number] }).inputs)
      return new Response(fake.dispatch === 204 ? null : '{}', { status: fake.dispatch })
    }
    const runs = () => dispatched.map((one, index) => ({ id: index + 1, display_title: `build ${one.build_id}`, ...fake.run }))
    if (api.startsWith('/workflows/build-app.yml/runs')) return Response.json({ workflow_runs: fake.run ? runs() : [] })
    const one = /^\/runs\/(\d+)$/.exec(api)
    if (one) return Response.json(runs()[Number(one[1]) - 1])
    if (/^\/runs\/\d+\/artifacts$/.test(api)) {
      const failed = fake.run?.conclusion !== 'success'
      return Response.json({ artifacts: failed ? [{ id: 2, name: 'log', size_in_bytes: 500 }] : [{ id: 1, name: 'html', size_in_bytes: 500 }] })
    }
    const artifact = /^\/artifacts\/(\d+)\/zip$/.exec(api)
    if (artifact) return new Response(null, { status: 302, headers: { Location: `https://blob.example/${artifact[1]}` } })
    if (url === 'https://blob.example/1' || url === 'https://blob.example/2') {
      const bytes = url.endsWith('1') ? zip('app.html', text(fake.html)) : zip('log.txt', text(fake.log))
      return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } })
    }
    throw new Error(`知らない URL: ${url}`)
  })
  return { fake, dispatched, calls }
}

// 時刻は、テストから進める（GitHub に聞くのは、数秒に1回までなので）
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-11T12:00:00.000Z'), toFake: ['Date'] })
})
const later = (ms = CHECK_MS) => vi.setSystemTime(Date.now() + ms)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function setup(token: string | null = TOKEN) {
  const base = fakeEnv()
  return { ...base, env: { ...base.env, ...(token ? { GITHUB_BUILD_TOKEN: token } : {}) } as Env }
}

const WANTED = { repo: 'o/app', branch: 'main', path: '/' }

async function ask(env: Env, body: object = WANTED, { ip = '192.0.2.1', type = 'application/json' } = {}) {
  const response = await handle(
    new Request('https://tool.test/api/builds', { method: 'POST', headers: { 'Content-Type': type, 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }),
    env,
  )
  return { status: response.status, body: (await response.json()) as { buildId: string; status: string; commit: string; error?: string } }
}

/** 少し時間がたってから、様子を聞く */
async function poll(env: Env, id: string) {
  later()
  const response = await handle(new Request(`https://tool.test/api/builds/${id}`), env)
  return (await response.json()) as { status: string; commit: string; error: string | null }
}

/** 頼んで、組み立てが成功した所まで進める */
async function built(env: Env, github: ReturnType<typeof stubGithub>, body: object = WANTED) {
  const { body: answer } = await ask(env, body)
  github.fake.run = { status: 'completed', conclusion: 'success' }
  await poll(env, answer.buildId)
  return answer.buildId
}

async function send(env: Env, url: string, html: string, headers: Record<string, string>) {
  const bytes = text(html)
  const response = await handle(
    new Request(`https://tool.test${url}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/html',
        'Content-Length': String(bytes.length),
        'X-File-Name': 'app',
        'X-Name': 'tester',
        'X-Html-Width': 'phone',
        ...headers,
      },
      body: bytes,
    }),
    env,
  )
  return { status: response.status, body: (await response.json()) as { placeId: string; number: number; error?: string } }
}

const from = (buildId: string, over: Partial<typeof WANTED> = {}) => ({
  'X-Github-Build': buildId,
  'X-Github-Repo': encodeURIComponent(over.repo ?? WANTED.repo),
  'X-Github-Branch': encodeURIComponent(over.branch ?? WANTED.branch),
  'X-Github-Path': encodeURIComponent(over.path ?? WANTED.path),
})

describe('組み立てを頼んで、受け取る', () => {
  it('頼むと Actions が動き、済むと done になって、HTML が読める。鍵は、移った先には付けない', async () => {
    const github = stubGithub()
    const { env, FILES } = setup()
    const asked = await ask(env)
    expect(asked.status).toBe(200)
    expect(asked.body).toEqual({ buildId: expect.stringMatching(/^[a-z0-9]{16}$/), status: 'queued', commit: 'a'.repeat(40) })
    expect(github.dispatched).toEqual([{ build_id: asked.body.buildId, repo: 'o/app', commit: 'a'.repeat(40), path: '/' }])

    const id = asked.body.buildId
    expect((await poll(env, id)).status).toBe('queued')
    github.fake.run = { status: 'in_progress', conclusion: null }
    expect((await poll(env, id)).status).toBe('running')
    github.fake.run = { status: 'completed', conclusion: 'success' }
    expect(await poll(env, id)).toEqual({ status: 'done', commit: 'a'.repeat(40), error: null })

    const file = await handle(new Request(`https://tool.test/api/builds/${id}/file`), env)
    expect(await file.text()).toBe(HTML)
    expect(file.headers.get('Content-Security-Policy')).toBe('sandbox')
    // 一時の zip は、残さない
    expect([...FILES.files.keys()]).toEqual([`builds/${id}.html`])
    expect(github.calls.filter((call) => call.url.startsWith('https://blob.example/')).map((call) => call.authorization)).toEqual([null])
    expect(JSON.stringify(asked.body)).not.toContain(TOKEN)
  })

  it('同じリポジトリ・コミット・フォルダは、前の結果を使う。別のブランチでも、そのブランチで場を作れる', async () => {
    const github = stubGithub()
    const { env } = setup()
    const first = await built(env, github)
    expect((await ask(env)).body).toMatchObject({ buildId: first, status: 'done' })
    const other = await ask(env, { ...WANTED, branch: 'other' })
    expect(other.body.status).toBe('done')
    expect(other.body.buildId).not.toBe(first)
    expect(github.dispatched).toHaveLength(1)
    expect((await send(env, '/api/places', HTML, from(other.body.buildId, { branch: 'other' }))).status).toBe(201)
  })

  it('失敗した時は、failed と、記録の終わりの 300 文字まで', async () => {
    const github = stubGithub({ log: `${'x'.repeat(400)}Error: 見つからない` })
    const { env } = setup()
    const { body } = await ask(env)
    github.fake.run = { status: 'completed', conclusion: 'failure' }
    const result = await poll(env, body.buildId)
    expect(result.status).toBe('failed')
    expect(result.error).toHaveLength(300)
    expect(result.error?.endsWith('Error: 見つからない')).toBe(true)
  })

  it('HTML が大きすぎて失敗した時は、その文', async () => {
    const github = stubGithub({ log: 'Error: HTML が大きすぎます（80MB。置けるのは 75MB まで）' })
    const { env } = setup()
    const { body } = await ask(env)
    github.fake.run = { status: 'completed', conclusion: 'failure' }
    expect((await poll(env, body.buildId)).error).toBe(TOO_LARGE)
  })

  it('打ち切られた時と、15分たっても結果が無い時は、timeout', async () => {
    const github = stubGithub()
    const { env } = setup()
    const first = await ask(env)
    github.fake.run = { status: 'completed', conclusion: 'cancelled' }
    expect((await poll(env, first.body.buildId)).status).toBe('timeout')

    github.fake.run = null
    const second = await ask(env)
    later(TIMEOUT_MS + 1000)
    expect((await poll(env, second.body.buildId)).status).toBe('timeout')
  })

  it('7日たった結果は、次に頼まれた時に消す', async () => {
    const github = stubGithub()
    const { env, DB, FILES } = setup()
    const old = await built(env, github)
    later(KEEP_MS + 1000)
    github.fake.commit = 'b'.repeat(40)
    await ask(env)
    expect(DB.rows('SELECT id FROM builds')).not.toContainEqual({ id: old })
    expect(FILES.files.has(`builds/${old}.html`)).toBe(false)
  })
})

describe('組み立て用のリポジトリ（GITHUB_BUILD_REPO）', () => {
  const actionsCalls = (calls: { url: string }[]) => calls.map((call) => call.url).filter((url) => url.includes('/actions/'))

  it('設定がある時は、頼む・様子を聞く・成果物を取るのが、全部そのリポジトリ', async () => {
    const github = stubGithub({ host: 'someone/app-build' })
    const base = setup()
    const env = { ...base.env, GITHUB_BUILD_REPO: ' someone/app-build\n' } as Env
    const id = await built(env, github)
    // 2回目は、覚えた実行の番号で聞く
    github.fake.commit = 'b'.repeat(40)
    github.fake.run = { status: 'in_progress', conclusion: null }
    const second = (await ask(env)).body.buildId
    await poll(env, second)
    await poll(env, second)
    const urls = actionsCalls(github.calls)
    expect(urls.every((url) => url.startsWith('https://api.github.com/repos/someone/app-build/actions/'))).toBe(true)
    for (const part of ['/dispatches', '/runs?', '/runs/2', '/artifacts/1/zip']) expect(urls.some((url) => url.includes(part)), part).toBe(true)
    expect((await poll(env, id)).status).toBe('done')
  })

  it('設定が無い時（空も同じ）は、この道具のリポジトリ', async () => {
    for (const named of [undefined, '', '  ']) {
      const github = stubGithub()
      const base = setup()
      const env = { ...base.env, GITHUB_BUILD_REPO: named } as Env
      expect((await ask(env)).status, String(named)).toBe(200)
      expect(actionsCalls(github.calls), String(named)).toEqual(['https://api.github.com/repos/p2hacks2026/pre-11/actions/workflows/build-app.yml/dispatches'])
    }
  })

  it('形が違う時は 503 build_not_configured で、GitHub には何も頼まない', async () => {
    for (const named of ['app-build', 'a/b/c', 'o/..', 'https://github.com/o/r', 'o/r?x=1']) {
      const github = stubGithub()
      const base = setup()
      const env = { ...base.env, GITHUB_BUILD_REPO: named } as Env
      expect(await ask(env), named).toMatchObject({ status: 503, body: { error: 'build_not_configured' } })
      expect(github.calls, named).toEqual([])
      expect(base.DB.rows('SELECT id FROM builds'), named).toEqual([])
    }
  })

  it('GitHub が頼みを断った時（承認待ち、許可が無い、設定が動かせない）は 503 で、行は残らない', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const dispatch of [401, 403, 404, 422]) {
      stubGithub({ dispatch })
      const { env, DB } = setup()
      expect(await ask(env), String(dispatch)).toMatchObject({ status: 503, body: { error: 'build_not_configured' } })
      expect(DB.rows('SELECT id FROM builds'), String(dispatch)).toEqual([])
    }
  })

  it('組み立ての設定は、写して置くだけで動く（型は、この道具のリポジトリの main から読む）', () => {
    const text = readFileSync('.github/workflows/build-app.yml', 'utf8').replaceAll('\r\n', '\n')
    expect(text).toContain('repository: p2hacks2026/pre-11\n          ref: main\n          path: tool\n')
    // 置いたリポジトリの中身には、頼らない
    expect(text).not.toMatch(/uses: \.\/|github\.repository|github\.sha|vars\./)
    expect(text.split('actions/checkout@').length - 1).toBe(2)
    expect(text.split('\n          repository: ').length - 1).toBe(2)
  })
})

describe('鍵と上限を使い切らせない', () => {
  it('続けて聞かれても、GitHub に聞くのは数秒に1回まで', async () => {
    const github = stubGithub()
    const { env } = setup()
    const { body } = await ask(env)
    const before = github.calls.length
    later()
    for (let i = 0; i < 10; i++) await handle(new Request(`https://tool.test/api/builds/${body.buildId}`), env)
    expect(github.calls.length - before).toBe(1)
    later()
    await handle(new Request(`https://tool.test/api/builds/${body.buildId}`), env)
    expect(github.calls.length - before).toBe(2)
  })

  it('IPv6 は、同じ /64 を1つの端末と数える', async () => {
    const github = stubGithub()
    const { env } = setup()
    github.fake.run = { status: 'completed', conclusion: 'cancelled' }
    for (let i = 0; i < PER_DEVICE_AN_HOUR; i++) {
      github.fake.commit = String(i).repeat(40)
      await poll(env, (await ask(env, WANTED, { ip: `2001:db8:1:2::${i + 1}` })).body.buildId)
    }
    github.fake.commit = 'f'.repeat(40)
    expect((await ask(env, WANTED, { ip: '2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd' })).status).toBe(429)
    expect((await ask(env, WANTED, { ip: '2001:db8:1:3::1' })).status).toBe(200)
  })

  it('この道具の Actions は、どれもキャッシュを使わない。組み立てる job は、権限が無い', () => {
    for (const name of readdirSync('.github/workflows')) {
      const text = readFileSync(`.github/workflows/${name}`, 'utf8')
      expect(text, name).not.toMatch(/^\s*cache:|actions\/cache/m)
      // setup-node は、何も書かないと、条件しだいでキャッシュを使う
      const setups = text.split('actions/setup-node@').length - 1
      expect(text.split('package-manager-cache: false').length - 1, name).toBe(setups)
    }
    const build = readFileSync('.github/workflows/build-app.yml', 'utf8')
    expect(build).toMatch(/^permissions: \{\}\r?$/m)
    expect(build).toMatch(/timeout-minutes: 10/)
    expect(build).not.toMatch(/secrets\.|github\.token/)
  })
})

describe('組み立てを断る', () => {
  it('鍵が無い時は 503', async () => {
    const github = stubGithub()
    const { env } = setup(null)
    expect(await ask(env)).toMatchObject({ status: 503, body: { error: 'build_not_configured' } })
    expect(github.calls).toHaveLength(0)
  })

  it('形が違う時は 400', async () => {
    stubGithub()
    const { env } = setup()
    for (const body of [{}, { ...WANTED, repo: 'o/..' }, { ...WANTED, path: '../x/' }, { ...WANTED, path: 'sub' }, { ...WANTED, branch: 'a b' }, { ...WANTED, placeId: 'x' }]) {
      expect(await ask(env, body)).toMatchObject({ status: 400, body: { error: 'bad_build' } })
    }
    expect(await ask(env, WANTED, { type: 'text/plain' })).toMatchObject({ status: 400 })
  })

  it('公開でない・フォルダが無い・ブランチが無い時は、Actions を動かさない', async () => {
    const closed = stubGithub({ refs: 401 })
    const { env } = setup()
    expect(await ask(env)).toMatchObject({ status: 403, body: { error: 'not_public' } })
    expect(closed.dispatched).toHaveLength(0)
    const empty = stubGithub({ files: ['index.html'] })
    expect(await ask(env)).toMatchObject({ status: 404, body: { error: 'not_found' } })
    expect(await ask(env, { ...WANTED, branch: 'none' })).toMatchObject({ status: 404 })
    expect(empty.dispatched).toHaveLength(0)
  })

  it('頼めなかった時は、行を残さない', async () => {
    stubGithub({ dispatch: 401 })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { env, DB } = setup()
    expect(await ask(env)).toMatchObject({ status: 503, body: { error: 'build_not_configured' } })
    expect(DB.rows('SELECT id FROM builds')).toEqual([])
  })

  it('端末ごとの1時間の回数を超えると 429。ほかの端末は頼める', async () => {
    const github = stubGithub()
    const { env } = setup()
    github.fake.run = { status: 'completed', conclusion: 'cancelled' }
    for (let i = 0; i < PER_DEVICE_AN_HOUR; i++) {
      github.fake.commit = String(i).repeat(40)
      await poll(env, (await ask(env)).body.buildId)
    }
    github.fake.commit = 'f'.repeat(40)
    expect(await ask(env)).toMatchObject({ status: 429, body: { error: 'build_busy' } })
    expect(github.dispatched).toHaveLength(PER_DEVICE_AN_HOUR)
    expect((await ask(env, WANTED, { ip: '192.0.2.2' })).status).toBe(200)
  })

  it('同時には3つまで。終わっていた物は、数えない', async () => {
    const github = stubGithub()
    const { env } = setup()
    for (let i = 0; i < 3; i++) {
      github.fake.commit = String(i).repeat(40)
      expect((await ask(env)).status).toBe(200)
    }
    github.fake.commit = 'f'.repeat(40)
    expect((await ask(env)).status).toBe(429)
    // 誰も状態を聞かないまま終わった物
    github.fake.run = { status: 'completed', conclusion: 'cancelled' }
    later()
    expect((await ask(env)).status).toBe(200)
  })

  it('全部で1時間20回まで', async () => {
    const github = stubGithub()
    const { env } = setup()
    github.fake.run = { status: 'completed', conclusion: 'cancelled' }
    for (let i = 0; i < ALL_AN_HOUR; i++) {
      github.fake.commit = i.toString(16).padStart(40, '0')
      const asked = await ask(env, WANTED, { ip: `198.51.100.${i}` })
      expect(asked.status).toBe(200)
      await poll(env, asked.body.buildId)
    }
    github.fake.commit = 'f'.repeat(40)
    expect((await ask(env, WANTED, { ip: '203.0.113.1' })).status).toBe(429)
  })
})

describe('組み立てた HTML で、場と版を作る', () => {
  it('同じ HTML なら場ができ、版の出どころに webApp が付く（Kotlin のフォルダと見分ける）', async () => {
    const github = stubGithub()
    const { env } = setup()
    const id = await built(env, github)
    const made = await send(env, '/api/places', HTML, from(id))
    expect(made.status).toBe(201)
    const place = (await (await handle(new Request(`https://tool.test/api/places/${made.body.placeId}`), env)).json()) as { versions: { github?: object }[] }
    expect(place.versions[0].github).toEqual({ ...WANTED, webApp: true })
  })

  it('違う HTML・違う出どころ・知らない番号は 400 で、場もファイルもできない', async () => {
    const github = stubGithub()
    const { env, DB, FILES } = setup()
    const id = await built(env, github)
    const swapped = HTML.replace('組み立てた', '差し替えた')
    expect(text(swapped).length).toBe(text(HTML).length)
    for (const [html, headers] of [
      [swapped, from(id)],
      [`${HTML} `, from(id)],
      [HTML, from(id, { branch: 'other' })],
      [HTML, from(id, { path: 'sub/' })],
      [HTML, from('0'.repeat(16))],
      [HTML, { 'X-Github-Build': id }],
    ] as const) {
      expect(await send(env, '/api/places', html, headers)).toMatchObject({ status: 400, body: { error: 'bad_build' } })
    }
    expect(DB.rows('SELECT id FROM places')).toEqual([])
    expect([...FILES.files.keys()]).toEqual([`builds/${id}.html`])
  })

  it('最新を取り込む: 同じコミットは unchanged。直した後は、組み立てた物だけが版になる', async () => {
    const github = stubGithub()
    const { env } = setup()
    const first = await built(env, github)
    const { placeId } = (await send(env, '/api/places', HTML, from(first))).body
    const versions = `/api/places/${placeId}/versions`

    expect(await ask(env, { ...WANTED, placeId })).toMatchObject({ status: 409, body: { error: 'unchanged' } })
    expect(await send(env, versions, HTML, { ...from(first), ...solving(env, placeId) })).toMatchObject({ status: 409, body: { error: 'unchanged' } })

    github.fake.commit = 'b'.repeat(40)
    github.fake.html = HTML.replace('組み立てた画面', '直した後の画面')
    github.fake.run = null
    const second = await built(env, github, { ...WANTED, placeId })
    // 組み立ての番号を付けずに、同じ出どころを名乗っても、版にならない
    const { 'X-Github-Build': _, ...named } = from(second)
    expect(await send(env, versions, github.fake.html, { ...named, ...solving(env, placeId) })).toMatchObject({ status: 400, body: { error: 'bad_build' } })
    expect(await send(env, versions, HTML, { ...from(second), ...solving(env, placeId) })).toMatchObject({ status: 400, body: { error: 'bad_build' } })
    expect(await send(env, versions, github.fake.html, { ...from(second), ...solving(env, placeId) })).toMatchObject({ status: 201, body: { number: 2 } })
  })
})

describe('移った先の画面のタブ（決まり「移った先の画面」）', () => {
  const screenHeaders = (origin: string, screen = '/cart', over: Partial<typeof WANTED> = {}) => ({
    'X-From-Place': origin,
    'X-File-Name': encodeURIComponent(screen),
    'X-Github-Repo': encodeURIComponent(over.repo ?? WANTED.repo),
    'X-Github-Branch': encodeURIComponent(over.branch ?? WANTED.branch),
    'X-Github-Path': encodeURIComponent(over.path ?? WANTED.path),
    'X-Github-Screen': encodeURIComponent(screen),
  })
  const readPlace = async (env: Env, placeId: string) =>
    (await (await handle(new Request(`https://tool.test/api/places/${placeId}`), env)).json()) as {
      versions: { number: number; fileName: string; github?: object }[]
      tabs: { placeId: string; fileName: string; app?: object; screen?: string }[]
    }

  async function origin() {
    const github = stubGithub()
    const base = setup()
    const id = await built(base.env, github)
    const { placeId } = (await send(base.env, '/api/places', HTML, from(id))).body
    return { ...base, github, placeId, buildId: id }
  }

  it('元のタブの版と同じ HTML で、画面の path のタブができる。元のタブは変わらない', async () => {
    const { env, placeId } = await origin()
    const made = await send(env, '/api/places', HTML, screenHeaders(placeId))
    expect(made.status).toBe(201)
    const tab = await readPlace(env, made.body.placeId)
    expect(tab.versions).toHaveLength(1)
    expect(tab.versions[0]).toMatchObject({ fileName: '/cart', github: { ...WANTED, webApp: true, screen: '/cart' } })
    // どちらの場から読んでも、タブは作った順。同じアプリの見分け（app）と、画面の path（screen）が付く
    const app = WANTED
    expect(tab.tabs).toMatchObject([{ placeId, fileName: 'app', app }, { placeId: made.body.placeId, fileName: '/cart', app, screen: '/cart' }])
    expect(tab.tabs[0]).not.toHaveProperty('screen')
    const first = await readPlace(env, placeId)
    expect(first.versions).toHaveLength(1)
    expect(first.tabs).toEqual(tab.tabs)
    expect(first.versions[0].github).not.toHaveProperty('screen')
  })

  it('違う HTML・元と違う出どころ・形の違う path・組み立ての番号つきは断る。場もファイルもできない', async () => {
    const { env, DB, FILES, placeId, buildId } = await origin()
    const places = DB.rows('SELECT id FROM places').length
    const files = FILES.files.size
    const swapped = HTML.replace('組み立てた', '差し替えた')
    for (const [html, headers] of [
      [swapped, screenHeaders(placeId)],
      [`${HTML} `, screenHeaders(placeId)],
      [HTML, screenHeaders(placeId, '/cart', { branch: 'other' })],
      [HTML, screenHeaders(placeId, '/cart', { path: 'sub/' })],
      [HTML, screenHeaders(placeId, 'cart')],
      [HTML, screenHeaders(placeId, '/cart?id=1')],
      [HTML, screenHeaders(placeId, '/a b')],
      [HTML, { ...screenHeaders(placeId), 'X-Github-Build': buildId }],
      [HTML, { ...screenHeaders(placeId), 'X-From-Place': '' }],
      [HTML, { ...screenHeaders(placeId), 'X-From-Place': 'z'.repeat(16) }],
    ] as const) {
      const result = await send(env, '/api/places', html, headers)
      expect(result.status).toBe(400)
    }
    expect(DB.rows('SELECT id FROM places')).toHaveLength(places)
    expect(FILES.files.size).toBe(files)
  })

  it('画面の名前（X-File-Name）が path と違う時は断る。元のタブが古い版を見せていても、見せていた版（X-Base-Version）と同じ HTML なら作れる', async () => {
    const { env, github, placeId } = await origin()
    expect(await send(env, '/api/places', HTML, { ...screenHeaders(placeId), 'X-File-Name': 'cart' })).toMatchObject({ status: 400, body: { error: 'bad_source' } })
    // 元のタブに、新しい版が足された後
    github.fake.commit = 'b'.repeat(40)
    github.fake.html = HTML.replace('組み立てた画面', '直した後の画面')
    github.fake.run = null
    const second = await built(env, github, { ...WANTED, placeId })
    expect(await send(env, `/api/places/${placeId}/versions`, github.fake.html, { ...from(second), ...solving(env, placeId) })).toMatchObject({ status: 201, body: { number: 2 } })
    // 古い版（1）を見せていた画面からは、1 の HTML で作れる。何も言わなければ、新しい版と比べるので、断られる
    expect((await send(env, '/api/places', HTML, { ...screenHeaders(placeId), 'X-Base-Version': '1' })).status).toBe(201)
    expect((await send(env, '/api/places', HTML, screenHeaders(placeId))).status).toBe(400)
    expect((await send(env, '/api/places', HTML, { ...screenHeaders(placeId), 'X-Base-Version': 'x' })).status).toBe(400)
  })

  it('Web のアプリの版でない場からは、作れない', async () => {
    const { env } = setup()
    const plain = await send(env, '/api/places', HTML, {})
    expect(await send(env, '/api/places', HTML, screenHeaders(plain.body.placeId))).toMatchObject({ status: 400, body: { error: 'bad_source' } })
  })

  it('移った先のタブの「最新を取り込む」は、そのタブだけに版を足す。画面の path が違うと、足せない', async () => {
    const { env, github, placeId } = await origin()
    const tab = (await send(env, '/api/places', HTML, screenHeaders(placeId))).body.placeId
    github.fake.commit = 'b'.repeat(40)
    github.fake.html = HTML.replace('組み立てた画面', '直した後の画面')
    github.fake.run = null
    const second = await built(env, github, { ...WANTED, placeId: tab })
    const url = `/api/places/${tab}/versions`
    const named = { ...from(second), 'X-Github-Screen': encodeURIComponent('/cart') }
    expect(await send(env, url, github.fake.html, { ...from(second), ...solving(env, tab) })).toMatchObject({ status: 400, body: { error: 'bad_source' } })
    expect(await send(env, url, github.fake.html, { ...named, 'X-Github-Screen': encodeURIComponent('/pay'), ...solving(env, tab) })).toMatchObject({ status: 400, body: { error: 'bad_source' } })
    expect(await send(env, url, github.fake.html, { ...named, ...solving(env, tab) })).toMatchObject({ status: 201, body: { number: 2 } })
    const after = await readPlace(env, tab)
    expect(after.versions.map((version) => version.github)).toMatchObject([{ screen: '/cart' }, { screen: '/cart' }])
    // 元のタブの版は、増えない
    expect((await readPlace(env, placeId)).versions).toHaveLength(1)
  })
})
