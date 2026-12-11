import { HTML_TYPE } from '../../shared/files.ts'
import { type GithubSource, sourceName } from '../../shared/github.ts'

// 決まり「Web のアプリの組み立て」の、画面の側。Worker の /api/builds に組み立てを頼み、できるまで聞いて、HTML を受け取る。

/** 状態を聞く間隔 */
export const POLL_MS = 5000
/** Worker は 15 分で timeout を返す。返らない時のために、端末でも打ち切る */
export const GIVE_UP_MS = 16 * 60_000
/** 状態を聞くのに、続けてこの回数失敗したら、あきらめる */
export const MAX_MISSES = 5
/** できた HTML が上限より大きい時に、Worker が error に入れる文 */
const TOO_LARGE_ERROR = 'ファイルが大きすぎます'

/**
 * 組み立てられなかった時。source は、どれが組み立てられなかったか。
 * reason は、Worker が断った語（not_public、build_busy など）か、build_failed（組み立てに失敗）、timeout、too_large、unreachable（聞けなかった）。
 * log は、組み立ての記録の終わりの方（build_failed の時だけ）
 */
export class BuildError extends Error {
  readonly source: GithubSource
  readonly reason: string
  readonly log: string
  constructor(source: GithubSource, reason: string, log = '') {
    super(reason)
    this.source = source
    this.reason = reason
    this.log = log
  }
}

/** 組み立てた物1つ。file の名前は、版の名前（フォルダの名前） */
export type BuiltApp = { source: GithubSource; file: File; buildId: string }

type Options = {
  signal: AbortSignal
  /** 「最新を取り込む」の時の場。前の版を組み立てたコミットと同じ時は、Worker が unchanged で断る */
  placeId?: string
}

type State = { status: string; error: string }

const errorWord = async (response: Response) => ((await response.json().catch(() => ({}))) as { error?: string }).error

/** 通信の失敗も、どれの失敗かが分かる形（BuildError）にする。待つのをやめた時は、そのまま */
async function reach<T>(source: GithubSource, signal: AbortSignal, read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch (error) {
    if (signal.aborted || error instanceof BuildError) throw error
    throw new BuildError(source, 'unreachable')
  }
}

/** 組み立てを頼む。前の結果を使う時は、初めから done */
async function ask(source: GithubSource, { signal, placeId }: Options): Promise<{ buildId: string; status: string }> {
  const response = await reach(source, signal, () =>
    fetch('/api/builds', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo: source.repo, branch: source.branch, path: source.path, ...(placeId ? { placeId } : {}) }),
    }),
  )
  const data = (await response.json().catch(() => ({}))) as { buildId?: unknown; status?: unknown; error?: string }
  const buildId = typeof data.buildId === 'string' || typeof data.buildId === 'number' ? String(data.buildId) : ''
  if (!response.ok || !buildId) throw new BuildError(source, data.error ?? 'unreachable')
  return { buildId, status: String(data.status ?? 'queued') }
}

/** 状態を聞く。今は聞けない時（通信の失敗、Worker の側の一時の失敗）は null */
async function readState(source: GithubSource, buildId: string, signal: AbortSignal): Promise<State | null> {
  try {
    const response = await fetch(`/api/builds/${encodeURIComponent(buildId)}`, { signal, cache: 'no-store' })
    if (response.status === 404) throw new BuildError(source, 'unreachable')
    const data = (await response.json()) as { status?: unknown; error?: unknown }
    if (!response.ok || typeof data.status !== 'string') return null
    return { status: data.status, error: typeof data.error === 'string' ? data.error : '' }
  } catch (error) {
    if (signal.aborted || error instanceof BuildError) throw error
    return null
  }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const stop = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
}

/** できるまで待って、HTML を受け取る */
async function receive(source: GithubSource, buildId: string, status: string, signal: AbortSignal): Promise<BuiltApp> {
  const until = Date.now() + GIVE_UP_MS
  let state: State = { status, error: '' }
  // 初めから失敗の時は、記録を読むために、1回聞く
  if (status === 'failed') state = (await readState(source, buildId, signal)) ?? state
  let misses = 0
  while (state.status === 'queued' || state.status === 'running') {
    await delay(POLL_MS, signal)
    const next = await readState(source, buildId, signal)
    if (next) {
      misses = 0
      state = next
    } else if (++misses >= MAX_MISSES) {
      throw new BuildError(source, 'unreachable')
    }
    if (Date.now() >= until && (state.status === 'queued' || state.status === 'running')) throw new BuildError(source, 'timeout')
  }
  if (state.status === 'timeout') throw new BuildError(source, 'timeout')
  if (state.status === 'failed') {
    if (state.error === TOO_LARGE_ERROR) throw new BuildError(source, 'too_large')
    throw new BuildError(source, 'build_failed', state.error)
  }
  if (state.status !== 'done') throw new BuildError(source, 'unreachable')
  const html = await reach(source, signal, async () => {
    const response = await fetch(`/api/builds/${encodeURIComponent(buildId)}/file`, { signal })
    if (!response.ok) throw new BuildError(source, (await errorWord(response)) ?? 'unreachable')
    return response.blob()
  })
  return { source, buildId, file: new File([html], sourceName(source), { type: HTML_TYPE }) }
}

/**
 * Web のアプリを組み立てて、HTML を受け取る（渡した順）。先に全部を頼み（押した時のコミットで組み立てる）、まとめて待つ。
 * どれか1つでも組み立てられない時は、その BuildError を投げ、ほかを待つのもやめる（頼んだ組み立ては、止めない）
 */
export async function buildWebApps(sources: GithubSource[], options: Options): Promise<BuiltApp[]> {
  const stop = new AbortController()
  const cancel = () => stop.abort(options.signal.reason)
  options.signal.addEventListener('abort', cancel, { once: true })
  if (options.signal.aborted) cancel()
  try {
    const asked: { source: GithubSource; buildId: string; status: string }[] = []
    for (const source of sources) asked.push({ source, ...(await ask(source, { ...options, signal: stop.signal })) })
    return await Promise.all(asked.map(({ source, buildId, status }) => receive(source, buildId, status, stop.signal)))
  } catch (error) {
    stop.abort()
    throw error
  } finally {
    options.signal.removeEventListener('abort', cancel)
  }
}
