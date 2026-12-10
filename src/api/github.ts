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
