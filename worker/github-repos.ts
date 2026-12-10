import { githubToken } from './github.ts'
import { refuse } from './requests.ts'

// 決まり「リポジトリを選ぶ」。この道具（GitHub App）を入れたリポジトリのうち、ログインした人が見られる物を返す。
// ログインした人のトークンで、GitHub の「入れた所の一覧」と「入れた所ごとのリポジトリ」を読む。トークンは、画面に返さない。

type GithubEnv = Env & { GITHUB_APP_SLUG?: string }

/** 画面に返す、リポジトリ1つ。private は、非公開のリポジトリか */
export type GithubRepo = { id: number; fullName: string; private: boolean }

// 1回で読む数（GitHub の上限）と、入れた所1つあたり読む回数の上限（100 × 10 で、1000 まで）
const PER_PAGE = 100
const MAX_PAGES = 10

/** GitHub がトークンを受け付けなかった時（取り消された時など） */
class GithubUnauthorized extends Error {}

async function readGithub(path: string, token: string): Promise<unknown> {
  const response = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      // GitHub は、User-Agent の無い問い合わせを断る
      'User-Agent': 'pre-11',
    },
  })
  if (response.status === 401) throw new GithubUnauthorized()
  if (!response.ok) throw new Error(`github ${path} ${response.status}`)
  return response.json()
}

/** list の名前の配列を、page を進めながら全部読む（上限まで） */
async function readAllPages(path: string, list: string, token: string): Promise<unknown[]> {
  const all: unknown[] = []
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = (await readGithub(`${path}?per_page=${PER_PAGE}&page=${page}`, token)) as Record<string, unknown>
    const items = Array.isArray(body[list]) ? (body[list] as unknown[]) : []
    all.push(...items)
    if (items.length < PER_PAGE) break
  }
  return all
}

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
    throw error
  }
  return Response.json({ repos, installUrl: installUrlOf(env) }, { headers: { 'Cache-Control': 'no-store' } })
}
