import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { type GithubSource, fileNameOfPath, fileTypeOfPath } from '../../shared/github.ts'
import { type FolderKind, folderFiles, listedChoices } from '../../shared/github-tree.ts'
import { publicBranches, publicHead, publicRaw, publicTree } from './github-public.ts'

// Worker の /api/github を呼ぶ所（決まり「GitHub でログイン」）。
// 中身を読む所は、先に Worker（ログインした人のトークン）で読み、ログインしていない時と、見つからない時は、
// 公開のリポジトリとして、端末から GitHub に直に読む（決まり「URL で開く」）。

/** 押すと、GitHub の許可の画面へ移る所。画面の行き先ではなく、Worker の受け口なので、ページごと移る */
export const GITHUB_LOGIN_URL = '/api/github/login'

/** configured は、道具の鍵が設定されているか。loggedIn は、GitHub でログインしているか */
export type GithubSession = { configured: boolean; loggedIn: boolean }

export async function fetchGithubSession(signal?: AbortSignal): Promise<GithubSession> {
  const response = await fetch('/api/github/session', { signal })
  if (!response.ok) throw new Error(`github_session_${response.status}`)
  const body = (await response.json()) as Partial<GithubSession>
  return { configured: body.configured === true, loggedIn: body.loggedIn === true }
}

/** この道具を入れたリポジトリ1つ（決まり「リポジトリを選ぶ」）。private は、非公開のリポジトリか */
export type GithubRepo = { id: number; fullName: string; private: boolean }

/** installUrl は、この道具をリポジトリに入れるための GitHub の画面（設定されていない時は null） */
export type GithubRepoList = { repos: GithubRepo[]; installUrl: string | null }

/** この道具を入れたリポジトリの一覧を読む。ログインしていない時（期限切れ・取り消し）は null */
export async function fetchGithubRepos(signal?: AbortSignal): Promise<GithubRepoList | null> {
  const response = await fetch('/api/github/repos', { signal })
  if (response.status === 401) return null
  if (!response.ok) throw new Error(`github_repos_${response.status}`)
  const body = (await response.json()) as Partial<GithubRepoList>
  // 入れるための画面は、GitHub の物だけを、リンクにする
  const installUrl = typeof body.installUrl === 'string' && body.installUrl.startsWith('https://github.com/') ? body.installUrl : null
  return { repos: Array.isArray(body.repos) ? body.repos : [], installUrl }
}

/** GitHub とのやり取りで断られた時の理由（Worker が返した error の語。not_logged_in、not_found、too_large など） */
export class GithubError extends Error {
  readonly reason: string
  constructor(reason: string) {
    super(reason)
    this.reason = reason
  }
}

async function readJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal })
  const data = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new GithubError(data.error ?? 'failed')
  return data
}

/**
 * viaWorker が「ログインしていない」「無い」で断られた時は、direct（端末から直に）で読み直す。
 * 公開でない時（closed）は、Worker の理由のまま断る（非公開のリポジトリは、「GitHub でログイン」を出すため）
 */
async function orPublic<T>(viaWorker: () => Promise<T>, direct: () => Promise<T>): Promise<T> {
  try {
    return await viaWorker()
  } catch (error) {
    if (!(error instanceof GithubError) || (error.reason !== 'not_logged_in' && error.reason !== 'not_found')) throw error
    try {
      return await direct()
    } catch (directError) {
      if (directError instanceof GithubError && directError.reason === 'closed') throw error
      // Worker が「無い」と答えるのは、ログインしている時。その人に「ログインすると読めます」は当てはまらない
      if (directError instanceof GithubError && directError.reason === 'rate_limited' && error.reason === 'not_found') throw new GithubError('github_busy')
      throw directError
    }
  }
}

/**
 * 1回の取り込み（「場を作る」を1回押した分）の中で、直に読んだブランチの今のコミットと一覧を覚えておく物。
 * いくつ選んでも、同じブランチの問い合わせは1回になる（ログインしない時に読める回数は少ない）。次に押した時は、新しく作って読み直す
 */
export type GithubReads = Map<string, Promise<unknown>>

function once<T>(reads: GithubReads | undefined, key: string, read: () => Promise<T>): Promise<T> {
  const kept = reads?.get(key) as Promise<T> | undefined
  if (kept) return kept
  const next = read()
  reads?.set(key, next)
  return next
}

const headOf = ({ repo, branch }: GithubSource, signal?: AbortSignal, reads?: GithubReads) => once(reads, `head ${repo} ${branch}`, () => publicHead(repo, branch, signal))

type Branches = { defaultBranch: string | null; branches: string[] }

/** リポジトリのブランチ（決まり「ファイルを選ぶ」）。defaultBranch は、既定のブランチ */
export function fetchGithubBranches(repo: string, signal?: AbortSignal): Promise<Branches> {
  return orPublic(
    () => workerBranches(repo, signal),
    () => publicBranches(repo, signal),
  )
}

async function workerBranches(repo: string, signal?: AbortSignal): Promise<Branches> {
  const data = await readJson<{ defaultBranch?: unknown; branches?: unknown }>(`/api/github/branches?repo=${encodeURIComponent(repo)}`, signal)
  const branches = Array.isArray(data.branches) ? data.branches.filter((name): name is string => typeof name === 'string') : []
  return { defaultBranch: typeof data.defaultBranch === 'string' ? data.defaultBranch : null, branches }
}

/** ブランチの中の、取り込める物の一覧。webApps は、files のうちの Web のアプリのフォルダ。processing は、files のうちの Processing のスケッチのフォルダ */
export type GithubList = { files: string[]; webApps: string[]; processing: string[] }

/** ブランチの中の、PNG、JPEG、HTML のファイルと、Kotlin と、Web のアプリのフォルダと、Processing のスケッチのフォルダの場所（決まり「ファイルを選ぶ」） */
export function fetchGithubFiles(repo: string, branch: string, signal?: AbortSignal): Promise<GithubList> {
  return orPublic(
    () => workerFiles(repo, branch, signal),
    async () => listedChoices((await publicTree(repo, await publicHead(repo, branch, signal), signal)).entries),
  )
}

async function workerFiles(repo: string, branch: string, signal?: AbortSignal): Promise<GithubList> {
  const query = `repo=${encodeURIComponent(repo)}&branch=${encodeURIComponent(branch)}`
  const data = await readJson<{ files?: unknown; webApps?: unknown; processing?: unknown }>(`/api/github/files?${query}`, signal)
  const paths = (value: unknown) => (Array.isArray(value) ? value.filter((path): path is string => typeof path === 'string') : [])
  return { files: paths(data.files), webApps: paths(data.webApps), processing: paths(data.processing) }
}

/**
 * GitHub のファイルの、今の中身を読み、端末のファイルと同じ形（File）にする。
 * 場を作る時に読む（決まり「ファイルを選ぶ」: 場を作る時に、その時のファイルの中身が版になる）
 */
export async function fetchGithubFile(source: GithubSource, signal?: AbortSignal, reads?: GithubReads): Promise<File> {
  const query = `repo=${encodeURIComponent(source.repo)}&branch=${encodeURIComponent(source.branch)}&path=${encodeURIComponent(source.path)}`
  const blob = await orPublic(
    async () => (await readRaw(`/api/github/file?${query}`, signal)).blob(),
    async () => {
      const { commit } = await headOf(source, signal, reads)
      return publicRaw(source.repo, commit, source.path, MAX_FILE_BYTES, signal)
    },
  )
  return new File([blob], fileNameOfPath(source.path), { type: fileTypeOfPath(source.path) ?? '' })
}

async function readRaw(url: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(url, { signal })
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string }
    throw new GithubError(data.error ?? 'failed')
  }
  return response
}

/**
 * Kotlin のプロジェクトのフォルダ（kind が processing の時は、Processing のスケッチのフォルダ）の中の、まとめるのに読むファイル。path は、フォルダからの場所。
 * at は、端末から直に読んだ一覧の時だけ付く（中身を読むコミットと、リポジトリの中の場所）
 */
export type GithubFolderFile = { path: string; sha: string; size: number; at?: { commit: string; path: string } }

export function fetchGithubFolder(source: GithubSource, signal?: AbortSignal, reads?: GithubReads, kind: FolderKind = 'kotlin'): Promise<GithubFolderFile[]> {
  return orPublic(
    () => workerFolder(source, signal, kind),
    () => publicFolder(source, signal, reads, kind),
  )
}

async function workerFolder(source: GithubSource, signal: AbortSignal | undefined, kind: FolderKind): Promise<GithubFolderFile[]> {
  const query = `repo=${encodeURIComponent(source.repo)}&branch=${encodeURIComponent(source.branch)}&path=${encodeURIComponent(source.path)}${kind === 'processing' ? '&kind=processing' : ''}`
  const data = await readJson<{ files?: unknown }>(`/api/github/folder?${query}`, signal)
  if (!Array.isArray(data.files)) throw new GithubError('failed')
  return data.files as GithubFolderFile[]
}

async function publicFolder(source: GithubSource, signal: AbortSignal | undefined, reads: GithubReads | undefined, kind: FolderKind): Promise<GithubFolderFile[]> {
  const head = await headOf(source, signal, reads)
  const tree = await once(reads, `tree ${source.repo} ${head.tree}`, () => publicTree(source.repo, head, signal))
  if (tree.truncated) throw new GithubError('too_large')
  const files = folderFiles(tree.entries, source.path, kind)
  if (typeof files === 'string') throw new GithubError(files)
  const prefix = source.path === '/' ? '' : source.path
  return files.map((file) => ({ ...file, at: { commit: tree.commit, path: `${prefix}${file.path}` } }))
}

/** fetchGithubFolder が返した1つの、中身そのもの。直に読んだ一覧の物は、raw から読む（GitHub の API の回数を使わない） */
export async function fetchGithubBlob(repo: string, file: GithubFolderFile, signal?: AbortSignal): Promise<Uint8Array> {
  const response = file.at
    ? await publicRaw(repo, file.at.commit, file.at.path, MAX_FILE_BYTES, signal)
    : await readRaw(`/api/github/blob?repo=${encodeURIComponent(repo)}&sha=${encodeURIComponent(file.sha)}`, signal)
  return new Uint8Array(await response.arrayBuffer())
}

/** 同時に読むファイルの数 */
const AT_ONCE = 6

/**
 * fetchGithubFolder が返した一覧の、中身を全部読む（一覧と同じ順）。
 * 1つでも読めなかったら、残りを読むのをやめて、その失敗を投げる
 */
export async function fetchGithubFolderFiles(repo: string, list: GithubFolderFile[], signal?: AbortSignal): Promise<{ path: string; bytes: Uint8Array }[]> {
  const stop = new AbortController()
  const abort = () => stop.abort()
  signal?.addEventListener('abort', abort)
  if (signal?.aborted) abort()
  const files = new Array<{ path: string; bytes: Uint8Array }>(list.length)
  let next = 0
  const readNext = async () => {
    while (next < list.length) {
      const index = next++
      const file = list[index]
      files[index] = { path: file.path, bytes: await fetchGithubBlob(repo, file, stop.signal) }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, readNext))
  } catch (error) {
    stop.abort()
    throw error
  } finally {
    signal?.removeEventListener('abort', abort)
  }
  return files
}
