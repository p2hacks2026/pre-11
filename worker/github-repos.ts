import { GithubBusy, GithubUnauthorized, readAllPages } from './github-api.ts'
import { githubToken } from './github.ts'
import { refuse } from './requests.ts'

// 決まり「リポジトリを選ぶ」。この道具（GitHub App）を入れたリポジトリのうち、ログインした人が見られる物を返す。
// ログインした人のトークンで、GitHub の「入れた所の一覧」と「入れた所ごとのリポジトリ」を読む。トークンは、画面に返さない。

type GithubEnv = Env & { GITHUB_APP_SLUG?: string }

/** 画面に返す、リポジトリ1つ。private は、非公開のリポジトリか */
export type GithubRepo = { id: number; fullName: string; private: boolean }

function toRepo(item: unknown): GithubRepo | null {
  const repo = item as { id?: unknown; full_name?: unknown; private?: unknown }
  if (typeof repo.id !== 'number' || typeof repo.full_name !== 'string') return null
  return { id: repo.id, fullName: repo.full_name, private: repo.private === true }
}

/** この道具を入れるための GitHub の画面。道具の名前（GITHUB_APP_SLUG）が無い時は null */
function installUrlOf(env: GithubEnv): string | null {
  const slug = env.GITHUB_APP_SLUG?.trim()
  return slug ? `https://github.com/apps/${encodeURIComponent(slug)}/installations/new` : null
}

/**
 * GET /api/github/repos。{ repos, installUrl } を返す。repos は名前の順。
 * ログインしていない時と、GitHub がトークンを受け付けない時は、401 と not_logged_in
 */
export async function listRepos(request: Request, env: GithubEnv): Promise<Response> {
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  let repos: GithubRepo[]
  try {
    const installations = await readAllPages('/user/installations', 'installations', token)
    const byId = new Map<number, GithubRepo>()
    for (const installation of installations) {
      const id = (installation as { id?: unknown }).id
      if (typeof id !== 'number') continue
      for (const item of await readAllPages(`/user/installations/${id}/repositories`, 'repositories', token)) {
        const repo = toRepo(item)
        if (repo) byId.set(repo.id, repo)
      }
    }
    repos = [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName, 'en', { sensitivity: 'base' }))
  } catch (error) {
    if (error instanceof GithubUnauthorized) return refuse(401, 'not_logged_in')
    if (error instanceof GithubBusy) return refuse(429, 'github_busy')
    throw error
  }
  return Response.json({ repos, installUrl: installUrlOf(env) }, { headers: { 'Cache-Control': 'no-store' } })
}
