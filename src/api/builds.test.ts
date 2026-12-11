import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { afterBuildFailed, buildFailureText, buildingText } from '../pages/web-build.ts'
import { BuildError, GIVE_UP_MS, MAX_MISSES, POLL_MS, buildWebApps } from './builds.ts'
import { addVersion } from './places.ts'

// 決まり「Web のアプリの組み立て」の、画面の側（頼む、待つ、受け取る）。Worker の /api/builds は、差し替える。

const app = { repo: 'me/app', branch: 'main', path: 'web/', webApp: true }
const top = { repo: 'me/top-app', branch: 'main', path: '/', webApp: true }

type Reply = { status?: number; body?: unknown } | 'offline'

/** /api/builds の代わり。states は、頼んだ番号ごとの、状態を聞くたびの返事（最後の1つは、繰り返す） */
function stubBuilds(asks: Reply[], states: Record<string, Reply[]> = {}) {
  const calls: { url: string; init?: RequestInit }[] = []
  const respond = (reply: Reply) => {
    if (reply === 'offline') throw new TypeError('offline')
    return Response.json(reply.body ?? {}, { status: reply.status ?? 200 })
  }
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
    if (url === '/api/builds') return respond(asks.shift() ?? { status: 500 })
    const file = /^\/api\/builds\/([^/]+)\/file$/.exec(url)
    if (file) return new Response(`<p>${file[1]}</p>`, { headers: { 'Content-Type': 'text/html' } })
    const queue = states[url.slice('/api/builds/'.length)] ?? []
    return respond((queue.length > 1 ? queue.shift() : queue[0]) ?? { status: 404 })
  })
  return calls
}

const queued = (buildId: string): Reply => ({ status: 202, body: { buildId, status: 'queued', commit: 'c' } })
const state = (status: string, error: string | null = null): Reply => ({ body: { status, commit: 'c', error } })

/** 時計を進めながら、終わるのを待つ */
async function finish<T>(running: Promise<T>, ms = POLL_MS * 10): Promise<{ value?: T; error?: unknown }> {
  const settled = running.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  )
  await vi.advanceTimersByTimeAsync(ms)
  return settled
}
const build = (sources = [app], signal = new AbortController().signal, placeId?: string) => buildWebApps(sources, { signal, placeId })
const textOf = (error: unknown) => buildFailureText(error, '場を作れませんでした')

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('組み立てを頼んで、受け取る', () => {
  it('頼んで、5秒ごとに聞き、済んだら HTML を読む。版の名前は、フォルダの名前', async () => {
    const calls = stubBuilds([queued('b1')], { b1: [state('queued'), state('running'), state('done')] })
    const running = build()
    await vi.advanceTimersByTimeAsync(POLL_MS - 1)
    expect(calls.map((call) => call.url)).toEqual(['/api/builds'])
    const { value } = await finish(running)
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ repo: 'me/app', branch: 'main', path: 'web/' })
    expect(value?.[0].buildId).toBe('b1')
    expect(value?.[0].file.name).toBe('web')
    expect(value?.[0].file.type).toBe('text/html')
    expect(await value?.[0].file.text()).toBe('<p>b1</p>')
  })

  it('前の結果を使う時（初めから done）は、聞かずに読む', async () => {
    const calls = stubBuilds([{ body: { buildId: 'b1', status: 'done', commit: 'c' } }])
    const { value } = await finish(build(), 0)
    expect(value?.[0].buildId).toBe('b1')
    expect(calls.map((call) => call.url)).toEqual(['/api/builds', '/api/builds/b1/file'])
  })

  it('「最新を取り込む」は、場の番号を付けて頼む。同じコミットは unchanged', async () => {
    const calls = stubBuilds([{ status: 409, body: { error: 'unchanged' } }])
    const { error } = await finish(build([app], undefined, 'abcd1234abcd1234'))
    expect(JSON.parse(String(calls[0].init?.body)).placeId).toBe('abcd1234abcd1234')
    expect((error as BuildError).reason).toBe('unchanged')
  })

  it('いくつもある時は、先に全部を頼み、渡した順に返す', async () => {
    const calls = stubBuilds([queued('b1'), queued('b2')], { b1: [state('running'), state('done')], b2: [state('done')] })
    const { value } = await finish(build([app, top]))
    expect(calls.slice(0, 2).map((call) => call.url)).toEqual(['/api/builds', '/api/builds'])
    expect(value?.map((built) => [built.buildId, built.file.name])).toEqual([
      ['b1', 'web'],
      ['b2', 'top-app'],
    ])
  })

  it('一時の通信の失敗では、あきらめない', async () => {
    stubBuilds([queued('b1')], { b1: ['offline', { status: 500, body: { error: 'failed' } }, state('done')] })
    expect((await finish(build())).value).toHaveLength(1)
  })

  it(`続けて${MAX_MISSES}回聞けない時は、やめる`, async () => {
    stubBuilds([queued('b1')], { b1: ['offline'] })
    const { error } = await finish(build())
    expect(textOf(error)).toBe('web: 場を作れませんでした')
  })

  it('待つのをやめると、それ以上は聞かない', async () => {
    const calls = stubBuilds([queued('b1')], { b1: [state('running')] })
    const controller = new AbortController()
    const settled = build([app], controller.signal).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(POLL_MS * 2)
    controller.abort()
    await settled
    const count = calls.length
    await vi.advanceTimersByTimeAsync(POLL_MS * 5)
    expect(calls).toHaveLength(count)
  })

  it('1つが失敗したら、ほかを聞くのもやめる', async () => {
    const calls = stubBuilds([queued('b1'), queued('b2')], { b1: [state('failed', 'log')], b2: [state('running')] })
    const { error } = await finish(build([app, top]))
    expect((error as BuildError).source).toBe(app)
    const count = calls.length
    await vi.advanceTimersByTimeAsync(POLL_MS * 5)
    expect(calls).toHaveLength(count)
  })
})

describe('組み立てられない時の文（頭に、版の名前）', () => {
  const failing = async (asks: Reply[], states: Record<string, Reply[]> = {}) => {
    stubBuilds(asks, states)
    return textOf((await finish(build())).error)
  }

  it('公開でない・回数の上限・鍵が無い', async () => {
    expect(await failing([{ status: 403, body: { error: 'not_public' } }])).toBe('web: 公開のリポジトリだけ、組み立てられます')
    expect(await failing([{ status: 429, body: { error: 'build_busy' } }])).toBe('web: 組み立てが混んでいます。しばらくしてから、もう一度押してください')
    expect(await failing([{ status: 503, body: { error: 'build_not_configured' } }])).toBe('web: この置き場所では、組み立てを使えません')
    expect(await failing([{ status: 404, body: { error: 'not_found' } }])).toBe('web: ファイルが見つかりません')
  })

  it('組み立ての失敗は、記録の終わりの方が付く', async () => {
    expect(await failing([queued('b1')], { b1: [state('failed', 'error: missing module\n')] })).toBe('web: 組み立てに失敗しました（error: missing module）')
    expect(await failing([{ body: { buildId: 'b2', status: 'failed' } }], { b2: [state('failed', 'x')] })).toBe('web: 組み立てに失敗しました（x）')
  })

  it('大きすぎる・時間切れ', async () => {
    expect(await failing([queued('b1')], { b1: [state('failed', 'ファイルが大きすぎます')] })).toBe('web: ファイルが大きすぎます')
    expect(await failing([queued('b1')], { b1: [state('timeout')] })).toBe('web: 組み立てが、時間内に終わりませんでした')
  })

  it('Worker が timeout を返さなくても、端末で打ち切る', async () => {
    stubBuilds([queued('b1')], { b1: [state('running')] })
    const { error } = await finish(build(), GIVE_UP_MS + POLL_MS)
    expect(textOf(error)).toBe('web: 組み立てが、時間内に終わりませんでした')
  })

  it('頼む時の通信の失敗にも、版の名前が付く', async () => {
    expect(await failing(['offline'])).toBe('web: 場を作れませんでした')
  })

  it('「最新を取り込む」の文。同じコミットは「変わっていません」', () => {
    expect(afterBuildFailed(new BuildError(app, 'unchanged'))).toEqual({ message: '変わっていません', login: false })
    expect(afterBuildFailed(new BuildError(app, 'build_busy')).message).toBe('web: 組み立てが混んでいます。しばらくしてから、もう一度押してください')
    expect(afterBuildFailed(new BuildError(app, 'unreachable')).message).toBe('web: 最新を取り込めませんでした')
  })

  it('版を足す時は、組み立ての番号を添える', async () => {
    const sent: Headers[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push(new Headers(init.headers))
      return Response.json({ number: 2 })
    })
    await addVersion('abc123', new File(['<p></p>'], 'web', { type: 'text/html' }), '直す人', 'phone', { numbers: [1], base: 1 }, app, 'b1')
    expect(sent[0].get('X-Github-Build')).toBe('b1')
  })

  it('待つ文は、版の名前を「、」でつなぐ', () => {
    expect(buildingText(['web', 'index.html'])).toBe('web、index.html を組み立てています（1〜3分）')
  })
})
