import { HTML_TYPE, MAX_FILE_BYTES } from '../shared/files.ts'
import { isBranchName, isFolderPath, isRepoName } from '../shared/github.ts'
import { githubHeaders, isBusy, readGithub } from './github-api.ts'
import { type CheckedSource, namedSource } from './github-files.ts'
import { blobSha, publicWebApp } from './github-public.ts'
import { refuse, withLength } from './requests.ts'
import { unzipEntry } from './unzip.ts'

// 決まり「Web のアプリの組み立て」。公開のリポジトリの Web のアプリを、組み立て用のリポジトリの GitHub Actions
// （.github/workflows/build-app.yml）で HTML 1つにする。Actions には、置き場所の URL も鍵も渡さない。
// この Worker が、鍵 GITHUB_BUILD_TOKEN で実行を頼み、状態を読み、成果物（artifact）を取りに行く。
// 鍵は、GitHub に渡すだけ。返事にも、ログにも出さない。

type BuildEnv = Env & { GITHUB_BUILD_TOKEN?: string; GITHUB_BUILD_REPO?: string }

const TOOL_REPO = 'p2hacks2026/pre-11'
const WORKFLOW = 'build-app.yml'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
/** 頼んでから、この時間がたっても結果が無い時は、timeout */
export const TIMEOUT_MS = 15 * MINUTE
/** 結果を残しておく間 */
export const KEEP_MS = 7 * 24 * HOUR
/** 1つの組み立ての様子を GitHub に聞くのは、この間に1回まで（番号は Actions の実行の名前に出るので、誰でも続けて聞ける） */
export const CHECK_MS = 4 * 1000
/** 結果を取りに行っている印が、この時間より古い時は、取りに行き直す */
const CLAIM_MS = 2 * MINUTE
// 回数の上限（前の結果を使う時は、数えない）
export const PER_DEVICE_AN_HOUR = 5
export const AT_ONCE = 3
export const ALL_AN_HOUR = 20

export const TOO_LARGE = 'ファイルが大きすぎます'
const NO_RECORD = '記録がありません'

const BUILD_ID = /^[a-z0-9]{16}$/
/** 失敗の記録の成果物の、大きさの上限（組み立ての設定が、300文字に切って置く） */
const MAX_LOG_BYTES = 64 * 1024

type Status = 'queued' | 'running' | 'done' | 'failed' | 'timeout'

type Build = {
  id: string
  repo: string
  branch: string
  commit_sha: string
  path: string
  status: Status
  run_id: number | null
  html_key: string | null
  html_sha: string | null
  html_size: number | null
  error: string | null
  requester: string
  created_at: string
}

/** 版の出どころ。commit は、Web のアプリの版だけに入る、組み立てたコミット */
export type VersionSource = CheckedSource & { commit?: string }

/** 組み立てに使う鍵と、組み立て用のリポジトリの Actions の URL の頭 */
type Target = { token: string; actions: string }

/**
 * 組み立て用のリポジトリは、置き場所の設定 GITHUB_BUILD_REPO（無い時は、この道具のリポジトリ）。
 * 鍵が無い時と、設定が「持ち主/名前」の形でない時は null（組み立てを使えない）
 */
function buildTarget(env: Env): Target | null {
  const { GITHUB_BUILD_TOKEN, GITHUB_BUILD_REPO } = env as BuildEnv
  const token = GITHUB_BUILD_TOKEN?.trim()
  const repo = GITHUB_BUILD_REPO?.trim() || TOOL_REPO
  return token && isRepoName(repo) ? { token, actions: `/repos/${repo}/actions` } : null
}
const isOpen = (status: Status) => status === 'queued' || status === 'running'
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16)
const noStore = { headers: { 'Cache-Control': 'no-store' } }

const readBuild = (env: Env, id: string) => env.DB.prepare('SELECT * FROM builds WHERE id = ?').bind(id).first<Build>()

/** 返事を返した後も、仕事を続けさせる（ctx.waitUntil） */
type Defer = (work: Promise<unknown>) => void

/** /api/builds の後ろの受け口 */
export async function routeBuilds(rest: string[], request: Request, env: Env, defer?: Defer): Promise<Response> {
  const [id, leaf, ...more] = rest
  if (id === undefined && request.method === 'POST') return requestBuild(request, env)
  if (id !== undefined && BUILD_ID.test(id) && more.length === 0 && request.method === 'GET') {
    if (leaf === undefined) return getBuild(id, env, defer)
    if (leaf === 'file') return getBuildFile(id, env)
  }
  return refuse(404, 'not_found')
}

type Wanted = { repo: string; branch: string; path: string; placeId: string | null }

/** 本文の JSON を読む。形が違う時は null。Content-Type を求めるのは、ほかのサイトの画面から、勝手に頼めないように */
async function readWanted(request: Request): Promise<Wanted | null> {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') ?? '')) return null
  if (Number(request.headers.get('Content-Length') ?? 0) > 4096) return null
  const text = await request.text()
  if (text.length > 4096) return null
  let value: { repo?: unknown; branch?: unknown; path?: unknown; placeId?: unknown } | null
  try {
    value = JSON.parse(text) as typeof value
  } catch {
    return null
  }
  const { repo, branch, path, placeId = null } = value ?? {}
  if (typeof repo !== 'string' || typeof branch !== 'string' || typeof path !== 'string') return null
  if (!isRepoName(repo) || !isBranchName(branch) || !isFolderPath(path)) return null
  if (placeId !== null && (typeof placeId !== 'string' || !/^[a-z0-9]{16}$/.test(placeId))) return null
  return { repo, branch, path, placeId }
}

/** IPv6 は、1つの回線が /64 の中のアドレスをいくつでも使えるので、頭の 64 ビットでまとめる */
function network(ip: string): string {
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(8 - left.length - right.length, 0)).fill('0'), ...right]
  return all.slice(0, 4).map((part) => Number.parseInt(part, 16).toString(16)).join(':')
}

/** 頼んだ端末の印。IP そのものは残さない（鍵を混ぜるので、印から IP を当てられない） */
async function deviceMark(request: Request, token: string): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${token}:${network(ip)}`))
  return [...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * POST /api/builds。本文は JSON の { repo, branch, path, placeId? }（path は、終わりが / のフォルダ。いちばん上は /）。
 * 返すのは { buildId, status, commit }。同じリポジトリ、コミット、フォルダの済んだ結果があれば、組み立てずに、それを返す
 */
async function requestBuild(request: Request, env: Env): Promise<Response> {
  const target = buildTarget(env)
  if (!target) return refuse(503, 'build_not_configured')
  const wanted = await readWanted(request)
  if (!wanted) return refuse(400, 'bad_build')
  const { repo, branch, path, placeId } = wanted

  const found = await publicWebApp({ repo, branch, path })
  if (found === 'closed') return refuse(403, 'not_public')
  if (found === 'busy') return refuse(429, 'build_busy')
  if (typeof found === 'string') return refuse(404, 'not_found')
  const { commit } = found
  const answer = (buildId: string, status: Status) => Response.json({ buildId, status, commit }, noStore)

  // 「最新を取り込む」。場のいちばん新しい「GitHub から取り込んだ版」を、同じコミットで組み立てた時は、組み立てない
  if (placeId) {
    const last = await env.DB.prepare(
      'SELECT github_repo, github_path, github_commit FROM versions WHERE place_id = ? AND github_repo IS NOT NULL ORDER BY number DESC LIMIT 1',
    )
      .bind(placeId)
      .first<{ github_repo: string; github_path: string; github_commit: string | null }>()
    if (last && last.github_repo === repo && last.github_path === path && last.github_commit === commit) return refuse(409, 'unchanged')
  }

  await removeOld(env)

  // 前の結果（済んだ物）か、同じブランチで今動いている物があれば、それを使う
  const before = await env.DB.prepare(
    `SELECT * FROM builds WHERE repo = ? AND commit_sha = ? AND path = ?
       AND (status = 'done' OR (status IN ('queued', 'running') AND branch = ? AND created_at > ?))
     ORDER BY (status = 'done') DESC, (branch = ?) DESC, created_at DESC LIMIT 1`,
  )
    .bind(repo, commit, path, branch, ago(TIMEOUT_MS), branch)
    .first<Build>()
  if (before) {
    if (before.branch === branch) return answer(before.id, before.status)
    // 別のブランチの同じコミット。場を作る時にブランチも比べるので、同じ結果を指す行を、このブランチの名前で足す
    const id = newId()
    await env.DB.prepare(
      `INSERT INTO builds (id, repo, branch, commit_sha, path, status, run_id, html_key, html_sha, html_size, requester, created_at)
       VALUES (?, ?, ?, ?, ?, 'done', ?, ?, ?, ?, '', ?)`,
    )
      .bind(id, repo, branch, commit, path, before.run_id, before.html_key, before.html_sha, before.html_size, before.created_at)
      .run()
    return answer(id, 'done')
  }

  // 待つのをやめた人の組み立ては、終わっていても「動いている」のままなので、混んで見える時は、先に確かめる
  const open = await env.DB.prepare("SELECT * FROM builds WHERE status IN ('queued', 'running') AND created_at > ?").bind(ago(TIMEOUT_MS)).all<Build>()
  if (open.results.length >= AT_ONCE) for (const build of open.results) await refresh(env, build)

  const id = newId()
  const requester = await deviceMark(request, target.token)
  // 上限の確かめと、行を足すことは、1つの文で（同時に頼まれても、超えないように）
  const added = await env.DB.prepare(
    `INSERT INTO builds (id, repo, branch, commit_sha, path, status, requester, created_at)
     SELECT ?, ?, ?, ?, ?, 'queued', ?, ?
     WHERE (SELECT COUNT(*) FROM builds WHERE requester = ? AND created_at > ?) < ?
       AND (SELECT COUNT(*) FROM builds WHERE status IN ('queued', 'running') AND created_at > ?) < ?
       AND (SELECT COUNT(*) FROM builds WHERE requester <> '' AND created_at > ?) < ?`,
  )
    .bind(id, repo, branch, commit, path, requester, new Date().toISOString(), requester, ago(HOUR), PER_DEVICE_AN_HOUR, ago(TIMEOUT_MS), AT_ONCE, ago(HOUR), ALL_AN_HOUR)
    .run()
  if (added.meta.changes !== 1) return refuse(429, 'build_busy')

  const forget = () => env.DB.prepare('DELETE FROM builds WHERE id = ?').bind(id).run()
  let response: Response
  try {
    response = await fetch(`https://api.github.com${target.actions}/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: githubHeaders(target.token),
      body: JSON.stringify({ ref: 'main', inputs: { build_id: id, repo, commit, path } }),
    })
  } catch (error) {
    await forget()
    throw error
  }
  if (!response.ok) {
    // 頼めなかった組み立ては、残さない（回数に数えない）
    await forget()
    console.error(`build dispatch ${response.status}`)
    if (await isBusy(response)) return refuse(429, 'build_busy')
    // 鍵が使えない（期限切れ、承認待ち、許可が無い）時と、組み立ての設定が無い・動かせない時
    if ([401, 403, 404, 422].includes(response.status)) return refuse(503, 'build_not_configured')
    throw new Error(`build dispatch ${response.status}`)
  }
  await response.body?.cancel()
  return answer(id, 'queued')
}

/** GET /api/builds/:id。{ status, commit, error }。済んでいない時は、GitHub の実行を見に行く */
async function getBuild(id: string, env: Env, defer?: Defer): Promise<Response> {
  let build = await readBuild(env, id)
  if (!build) return refuse(404, 'not_found')
  if (isOpen(build.status)) {
    const work = refresh(env, build)
    // 結果を取りに行っている途中で端末が切れても、最後まで進める
    defer?.(work)
    build = (await work) ?? build
  }
  return Response.json({ status: build.status, commit: build.commit_sha, error: build.error }, noStore)
}

/** GET /api/builds/:id/file。組み立てた HTML そのもの */
async function getBuildFile(id: string, env: Env): Promise<Response> {
  const build = await readBuild(env, id)
  const file = build?.status === 'done' && build.html_key ? await env.FILES.get(build.html_key) : null
  if (!file) return refuse(404, 'not_found')
  return new Response(file.body, {
    headers: {
      // 中身は、知らない人のコードから作った物。このサイトの上で開かれても動かないように、種類を決めず、閉じた所に置く
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'Content-Security-Policy': 'sandbox',
      'Content-Length': String(file.size),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  })
}

/** 済んでいない組み立ての今の様子を、GitHub から読んで、表に入れる。読めない時は、そのまま（次に聞かれた時に、また読む） */
async function refresh(env: Env, build: Build): Promise<Build | null> {
  const target = buildTarget(env)
  const turn = await env.DB.prepare("UPDATE builds SET checked_at = ? WHERE id = ? AND status IN ('queued', 'running') AND (checked_at IS NULL OR checked_at <= ?)")
    .bind(new Date().toISOString(), build.id, ago(CHECK_MS))
    .run()
  if (target && turn.meta.changes === 1) {
    try {
      await progress(env, build, target)
    } catch (error) {
      console.error(error)
    }
  }
  if (Date.now() - Date.parse(build.created_at) > TIMEOUT_MS) {
    // ほかの問い合わせが結果を取りに行っている間は、時間切れにしない
    await env.DB.prepare("UPDATE builds SET status = 'timeout' WHERE id = ? AND status IN ('queued', 'running') AND (claimed_at IS NULL OR claimed_at < ?)")
      .bind(build.id, ago(CLAIM_MS))
      .run()
  }
  return readBuild(env, build.id)
}

type Run = { id: number; status: string; conclusion: string | null; display_title?: string }
type Artifact = { id: number; name: string; size_in_bytes: number }

/** 終わりの様子（done、failed、timeout）を入れる */
async function finish(env: Env, id: string, status: Status, error: string | null = null, html: { key: string; sha: string; size: number } | null = null) {
  await env.DB.prepare("UPDATE builds SET status = ?, error = ?, html_key = ?, html_sha = ?, html_size = ?, claimed_at = NULL WHERE id = ? AND status IN ('queued', 'running')")
    .bind(status, error, html?.key ?? null, html?.sha ?? null, html?.size ?? null, id)
    .run()
}

/** 実行を、名前（組み立ての設定の run-name）で探す。まだ出ていない時は null */
async function findRun(env: Env, build: Build, target: Target): Promise<Run | null> {
  if (build.run_id !== null) return (await readGithub(`${target.actions}/runs/${build.run_id}`, target.token)) as Run
  const list = (await readGithub(`${target.actions}/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=30`, target.token)) as {
    workflow_runs?: Run[]
  }
  const run = list.workflow_runs?.find((one) => one.display_title === `build ${build.id}`) ?? null
  if (run) await env.DB.prepare('UPDATE builds SET run_id = ? WHERE id = ?').bind(run.id, build.id).run()
  return run
}

async function progress(env: Env, build: Build, target: Target): Promise<void> {
  const run = await findRun(env, build, target)
  if (!run) return
  if (run.status !== 'completed') {
    if (run.status === 'in_progress') await env.DB.prepare("UPDATE builds SET status = 'running' WHERE id = ? AND status = 'queued'").bind(build.id).run()
    return
  }
  // job が時間の上限（10分）を超えた時は、cancelled になる
  if (run.conclusion === 'cancelled' || run.conclusion === 'timed_out') return finish(env, build.id, 'timeout')

  const claimed = await env.DB.prepare(
    "UPDATE builds SET claimed_at = ?, status = 'running' WHERE id = ? AND status IN ('queued', 'running') AND (claimed_at IS NULL OR claimed_at < ?)",
  )
    .bind(new Date().toISOString(), build.id, ago(CLAIM_MS))
    .run()
  if (claimed.meta.changes !== 1) return
  try {
    const { artifacts = [] } = (await readGithub(`${target.actions}/runs/${run.id}/artifacts`, target.token)) as { artifacts?: Artifact[] }
    if (run.conclusion === 'success') await storeHtml(env, build, target, artifacts)
    else await storeFailure(env, build, target, artifacts)
  } catch (error) {
    await env.DB.prepare('UPDATE builds SET claimed_at = NULL WHERE id = ?').bind(build.id).run()
    throw error
  }
}

/** 成果物（zip）を R2 の一時の所に置いて、中の name を、take に渡す。使い終わったら、zip は消す。中に無い時は、take に null */
async function withArtifact<T>(
  env: Env,
  target: Target,
  artifact: Artifact,
  name: string,
  take: (entry: { stream: ReadableStream<Uint8Array>; size: number } | null) => Promise<T>,
): Promise<T> {
  // GitHub は、置き場所の URL（鍵が要らない）へ移すだけなので、移る先には、鍵を付けずに読みに行く
  const moved = await fetch(`https://api.github.com${target.actions}/artifacts/${artifact.id}/zip`, {
    headers: githubHeaders(target.token),
    redirect: 'manual',
  })
  const location = moved.headers.get('Location')
  await moved.body?.cancel()
  if (!location) throw new Error(`build artifact ${moved.status}`)
  const response = await fetch(location)
  if (!response.ok || !response.body) throw new Error(`build artifact file ${response.status}`)

  const key = `builds/tmp/${newId()}.zip`
  try {
    const length = Number(response.headers.get('Content-Length') ?? '')
    let total = length
    if (Number.isInteger(length) && length > 0) {
      await env.FILES.put(key, withLength(response.body, length))
    } else {
      const bytes = await response.arrayBuffer()
      total = bytes.byteLength
      await env.FILES.put(key, bytes)
    }
    return await take(await unzipEntry(env.FILES, key, total, name))
  } finally {
    await env.FILES.delete(key)
  }
}

/** できた HTML を R2 に置いて、done にする */
async function storeHtml(env: Env, build: Build, target: Target, artifacts: Artifact[]): Promise<void> {
  const artifact = artifacts.find((one) => one.name === 'html')
  if (!artifact) return finish(env, build.id, 'failed', NO_RECORD)
  // zip は、中身より少しだけ大きくなることがある
  if (artifact.size_in_bytes > MAX_FILE_BYTES + 1024 * 1024) return finish(env, build.id, 'failed', TOO_LARGE)
  await withArtifact(env, target, artifact, 'app.html', async (entry) => {
    if (!entry || entry.size < 1) return finish(env, build.id, 'failed', NO_RECORD)
    if (entry.size > MAX_FILE_BYTES) return finish(env, build.id, 'failed', TOO_LARGE)
    const key = `builds/${build.id}.html`
    try {
      await env.FILES.put(key, withLength(entry.stream, entry.size), { httpMetadata: { contentType: HTML_TYPE } })
      const stored = await env.FILES.get(key)
      if (!stored) throw new Error('組み立ての結果を置けなかった')
      const sha = await blobSha(stored.body, entry.size, 'SHA-256')
      await finish(env, build.id, 'done', null, { key, sha, size: entry.size })
    } catch (error) {
      await env.FILES.delete(key)
      throw error
    }
  })
}

/** 失敗の記録（組み立ての記録の終わりの方）を読んで、failed にする */
async function storeFailure(env: Env, build: Build, target: Target, artifacts: Artifact[]): Promise<void> {
  const artifact = artifacts.find((one) => one.name === 'log')
  let record = ''
  if (artifact && artifact.size_in_bytes <= MAX_LOG_BYTES) {
    record = await withArtifact(env, target, artifact, 'log.txt', async (entry) =>
      entry && entry.size <= MAX_LOG_BYTES ? new Response(entry.stream).text() : '',
    )
  }
  const tail = [...record.trim()].slice(-300).join('')
  await finish(env, build.id, 'failed', record.includes('HTML が大きすぎます') ? TOO_LARGE : tail || NO_RECORD)
}

/** 7日たった結果を消す（R2 の物は、新しい行が同じ物を指していない時だけ） */
async function removeOld(env: Env): Promise<void> {
  const before = ago(KEEP_MS)
  const old = await env.DB.prepare(
    `SELECT DISTINCT html_key FROM builds WHERE created_at < ? AND html_key IS NOT NULL
       AND html_key NOT IN (SELECT html_key FROM builds WHERE created_at >= ? AND html_key IS NOT NULL)`,
  )
    .bind(before, before)
    .all<{ html_key: string }>()
  for (const { html_key: key } of old.results) await env.FILES.delete(key)
  await env.DB.prepare('DELETE FROM builds WHERE created_at < ?').bind(before).run()
}

/**
 * 場を作る・版を足す時の X-Github-Build（頼んだ番号）を確かめる（決まり「Web のアプリの組み立て」）。
 * 組み立てが済んでいて、X-Github-* のリポジトリ・ブランチ・フォルダが組み立てと同じで、送られたファイルが HTML で、大きさが同じ時だけ、認める。
 * 中身が同じかは、R2 へ流しながら、印（sha）で比べる（matchSource）。違う時は、400 と bad_build
 */
export async function checkBuild(request: Request, env: Env, upload: { size: number; contentType: string }): Promise<VersionSource | Response> {
  const id = request.headers.get('X-Github-Build') ?? ''
  const source = namedSource(request)
  if (!BUILD_ID.test(id) || !source || upload.contentType !== HTML_TYPE) return refuse(400, 'bad_build')
  const build = await readBuild(env, id)
  if (!build || build.status !== 'done' || !build.html_sha) return refuse(400, 'bad_build')
  if (build.repo !== source.repo || build.branch !== source.branch || build.path !== source.path || build.html_size !== upload.size) {
    return refuse(400, 'bad_build')
  }
  return { ...source, sha: build.html_sha, bundled: false, commit: build.commit_sha }
}
