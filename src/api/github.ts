import { type GithubSource, fileNameOfPath, fileTypeOfPath } from '../../shared/github.ts'

// Worker の /api/github を呼ぶ所（決まり「GitHub でログイン」）。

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

/** リポジトリのブランチ（決まり「ファイルを選ぶ」）。defaultBranch は、既定のブランチ */
export async function fetchGithubBranches(repo: string, signal?: AbortSignal): Promise<{ defaultBranch: string | null; branches: string[] }> {
  const data = await readJson<{ defaultBranch?: unknown; branches?: unknown }>(`/api/github/branches?repo=${encodeURIComponent(repo)}`, signal)
  const branches = Array.isArray(data.branches) ? data.branches.filter((name): name is string => typeof name === 'string') : []
  return { defaultBranch: typeof data.defaultBranch === 'string' ? data.defaultBranch : null, branches }
}

/** ブランチの中の、PNG、JPEG、HTML のファイルの場所（決まり「ファイルを選ぶ」） */
export async function fetchGithubFiles(repo: string, branch: string, signal?: AbortSignal): Promise<string[]> {
  const query = `repo=${encodeURIComponent(repo)}&branch=${encodeURIComponent(branch)}`
  const data = await readJson<{ files?: unknown }>(`/api/github/files?${query}`, signal)
  return Array.isArray(data.files) ? data.files.filter((path): path is string => typeof path === 'string') : []
}

/**
 * GitHub のファイルの、今の中身を読み、端末のファイルと同じ形（File）にする。
 * 場を作る時に読む（決まり「ファイルを選ぶ」: 場を作る時に、その時のファイルの中身が版になる）
 */
export async function fetchGithubFile(source: GithubSource, signal?: AbortSignal): Promise<File> {
  const query = `repo=${encodeURIComponent(source.repo)}&branch=${encodeURIComponent(source.branch)}&path=${encodeURIComponent(source.path)}`
  const response = await fetch(`/api/github/file?${query}`, { signal })
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string }
    throw new GithubError(data.error ?? 'failed')
  }
  return new File([await response.blob()], fileNameOfPath(source.path), { type: fileTypeOfPath(source.path) ?? '' })
}
