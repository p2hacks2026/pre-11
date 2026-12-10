import { MAX_FILE_BYTES } from '../shared/files.ts'
import { type GithubSource, encodePath, fileTypeOfPath, isBranchName, isFilePath, isRepoName } from '../shared/github.ts'
import { GithubNotFound, GithubUnauthorized, readAllPages, readGithub, readGithubRaw } from './github-api.ts'
import { githubToken } from './github.ts'
import { readHeader, refuse } from './requests.ts'

// 決まり「ファイルを選ぶ」。リポジトリを選ぶとブランチ、ブランチを選ぶとファイル（PNG、JPEG、HTML）を返す。
// ファイルの中身は、ログインした人のトークンで GitHub から読み、そのまま端末へ渡す（端末で部品の地図を測ってから、場を作る道で送るため）。
// どれも、ログインした人のトークンで読むので、この道具を入れていないリポジトリと、その人が見られないリポジトリは、GitHub が 404 を返す。

/** 外から来たリポジトリの名前を、URL に入れる形にする（形は、呼ぶ前に isRepoName で確かめる） */
function repoPath(repo: string): string {
  const [owner, name] = repo.split('/')
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`
}

/** GitHub とのやり取りで起きた失敗を、決めた断り方にする。思っていない失敗は、そのまま投げる（500 と failed） */
function refuseGithub(error: unknown): Response {
  if (error instanceof GithubUnauthorized) return refuse(401, 'not_logged_in')
  if (error instanceof GithubNotFound) return refuse(404, 'not_found')
  throw error
}

/** GET /api/github/branches?repo=持ち主/名前。{ defaultBranch, branches }（branches は、GitHub が返す順） */
export async function listBranches(request: Request, env: Env): Promise<Response> {
  const repo = new URL(request.url).searchParams.get('repo') ?? ''
  if (!isRepoName(repo)) return refuse(400, 'bad_repo')
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  try {
    const info = (await readGithub(repoPath(repo), token)) as { default_branch?: unknown }
    const branches = (await readAllPages(`${repoPath(repo)}/branches`, null, token))
      .map((item) => (item as { name?: unknown }).name)
      .filter((name): name is string => typeof name === 'string' && isBranchName(name))
    const defaultBranch = typeof info.default_branch === 'string' ? info.default_branch : (branches[0] ?? null)
    return Response.json({ defaultBranch, branches }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return refuseGithub(error)
  }
}

/**
 * GET /api/github/files?repo=持ち主/名前&branch=ブランチ。{ files, truncated }。
 * files は、そのブランチの中の PNG、JPEG、HTML のファイルの場所（名前の順）。truncated は、GitHub が全部を返さなかった時（とても大きいリポジトリ）に true
 */
export async function listFiles(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams
  const repo = params.get('repo') ?? ''
  const branch = params.get('branch') ?? ''
  if (!isRepoName(repo)) return refuse(400, 'bad_repo')
  if (!isBranchName(branch)) return refuse(400, 'bad_branch')
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  try {
    // ブランチの名前は、URL の場所ではなく、? の後ろに入れる（/ を含む名前でも、別の所を指さないように）
    const commits = (await readGithub(`${repoPath(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=1`, token)) as {
      commit?: { tree?: { sha?: unknown } }
    }[]
    const treeSha = Array.isArray(commits) ? commits[0]?.commit?.tree?.sha : undefined
    if (typeof treeSha !== 'string' || !/^[0-9a-f]{40,64}$/.test(treeSha)) return refuse(404, 'not_found')
    const tree = (await readGithub(`${repoPath(repo)}/git/trees/${treeSha}?recursive=1`, token)) as { tree?: unknown; truncated?: unknown }
    const files = (Array.isArray(tree.tree) ? tree.tree : [])
      .filter((item) => (item as { type?: unknown }).type === 'blob')
      .map((item) => (item as { path?: unknown }).path)
      .filter((path): path is string => typeof path === 'string' && isFilePath(path))
      .sort((a, b) => a.localeCompare(b, 'en'))
    return Response.json({ files, truncated: tree.truncated === true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return refuseGithub(error)
  }
}

/** URL の ? の後ろから、出どころを読む。形が違う時は、断る返事 */
function sourceFromQuery(request: Request): GithubSource | Response {
  const params = new URL(request.url).searchParams
  const source = { repo: params.get('repo') ?? '', branch: params.get('branch') ?? '', path: params.get('path') ?? '' }
  if (!isRepoName(source.repo)) return refuse(400, 'bad_repo')
  if (!isBranchName(source.branch)) return refuse(400, 'bad_branch')
  if (!isFilePath(source.path)) return refuse(400, 'bad_path')
  return source
}

function contentsPath(source: GithubSource): string {
  return `${repoPath(source.repo)}/contents/${encodePath(source.path)}?ref=${encodeURIComponent(source.branch)}`
}

/**
 * GET /api/github/file?repo=&branch=&path=。ファイルの中身そのものを返す（端末が、部品の地図を測ってから、場を作る道で送る）。
 * 上限より大きい時は、413 と too_large。無い時と、見られない時は、404 と not_found
 */
export async function readFile(request: Request, env: Env): Promise<Response> {
  const source = sourceFromQuery(request)
  if (source instanceof Response) return source
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  let raw: Response
  try {
    raw = await readGithubRaw(contentsPath(source), token)
  } catch (error) {
    return refuseGithub(error)
  }
  const size = Number(raw.headers.get('Content-Length') ?? '')
  if (Number.isFinite(size) && size > MAX_FILE_BYTES) {
    await raw.body?.cancel()
    return refuse(413, 'too_large')
  }
  return new Response(raw.body, {
    headers: {
      // 中身は、ほかの人が作った物。このサイトの上で開かれても動かないように、種類を決めず、閉じた所に置く
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'Content-Security-Policy': 'sandbox',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...(Number.isFinite(size) && size > 0 ? { 'Content-Length': String(size) } : {}),
    },
  })
}

/** 版の表に入れる、GitHub から取り込んだ版の出どころ。sha は、GitHub の側のファイルの中身の印 */
export type CheckedSource = GithubSource & { sha: string }

/**
 * 場を作る時・版を足す時に添えられた出どころ（X-Github-Repo、X-Github-Branch、X-Github-Path。どれも encodeURIComponent した物）を確かめる。
 * 添えられていない時は null（端末のファイル）。ログインした人が、GitHub でそのファイルを見られて、
 * 送られたファイルと、種類と大きさが合う時だけ、出どころとして認める。合わない時は、断る返事
 */
export async function checkSource(request: Request, env: Env, upload: { size: number; contentType: string }): Promise<CheckedSource | null | Response> {
  const names = ['X-Github-Repo', 'X-Github-Branch', 'X-Github-Path']
  if (names.every((name) => request.headers.get(name) === null)) return null
  const source = { repo: readHeader(request, names[0]), branch: readHeader(request, names[1]), path: readHeader(request, names[2]) }
  if (!isRepoName(source.repo) || !isBranchName(source.branch) || !isFilePath(source.path)) return refuse(400, 'bad_source')
  if (fileTypeOfPath(source.path) !== upload.contentType) return refuse(400, 'bad_source')
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  let info: { type?: unknown; size?: unknown; sha?: unknown }
  try {
    info = (await readGithub(contentsPath(source), token)) as typeof info
  } catch (error) {
    return refuseGithub(error)
  }
  if (info.type !== 'file' || typeof info.sha !== 'string') return refuse(404, 'not_found')
  // 端末が読んだ後に、GitHub の側で変わった時（大きさが違う）は、出どころと中身がずれるので、断る
  if (info.size !== upload.size) return refuse(409, 'github_changed')
  return { ...source, sha: info.sha }
}
