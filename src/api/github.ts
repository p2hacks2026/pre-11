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
