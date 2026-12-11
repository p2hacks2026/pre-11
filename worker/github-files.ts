import { HTML_TYPE, MAX_FILE_BYTES } from '../shared/files.ts'
import {
  type GithubSource,
  encodePath,
  fileTypeOfPath,
  isBranchName,
  isFilePath,
  isFolderPath,
  isKotlinFilePath,
  isKotlinPath,
  isRepoName,
} from '../shared/github.ts'
import { kotlinChoices, kotlinRole } from '../shared/kotlin.ts'
import { GithubBusy, GithubNotFound, GithubUnauthorized, readAllPages, readGithub, readGithubRaw } from './github-api.ts'
import { githubToken } from './github.ts'
import { readHeader, refuse } from './requests.ts'

// 決まり「ファイルを選ぶ」。リポジトリを選ぶとブランチ、ブランチを選ぶとファイル（PNG、JPEG、HTML、Kotlin）を返す。
// ファイルの中身は、ログインした人のトークンで GitHub から読み、そのまま端末へ渡す（端末で部品の地図を測ってから、場を作る道で送るため）。
// Kotlin（フォルダか .kt）は、端末で HTML 1つにまとめてから送る（決まり「Kotlin の取り込み」）。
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
  if (error instanceof GithubBusy) return refuse(429, 'github_busy')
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

/** ブランチの中の、全部の物 */
type Tree = { entries: { path: string; type: string; mode: string; sha: string; size: number }[]; truncated: boolean }

const SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/
/** git の木の中の、ほかの場所を指すだけの物（中身は、指す先の場所の文字） */
const LINK_MODE = '120000'

/** ブランチの、今の中身の一覧を読む。ブランチが無い時は null */
async function readTree(repo: string, branch: string, token: string): Promise<Tree | null> {
  // ブランチの名前は、URL の場所ではなく、? の後ろに入れる（/ を含む名前でも、別の所を指さないように）
  const commits = (await readGithub(`${repoPath(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=1`, token)) as {
    commit?: { tree?: { sha?: unknown } }
  }[]
  const treeSha = Array.isArray(commits) ? commits[0]?.commit?.tree?.sha : undefined
  if (typeof treeSha !== 'string' || !SHA.test(treeSha)) return null
  const tree = (await readGithub(`${repoPath(repo)}/git/trees/${treeSha}?recursive=1`, token)) as { tree?: unknown; truncated?: unknown }
  const entries = (Array.isArray(tree.tree) ? (tree.tree as Record<string, unknown>[]) : []).flatMap((item) =>
    typeof item.path === 'string'
      ? [{ path: item.path, type: String(item.type), mode: String(item.mode ?? ''), sha: String(item.sha ?? ''), size: typeof item.size === 'number' ? item.size : 0 }]
      : [],
  )
  return { entries, truncated: tree.truncated === true }
}

/**
 * GET /api/github/files?repo=持ち主/名前&branch=ブランチ。{ files, truncated }。
 * files は、そのブランチの中の PNG、JPEG、HTML のファイルと、Kotlin（.kt のファイルと、Kotlin のプロジェクトのフォルダ）の場所（名前の順）。
 * フォルダは、終わりに / が付く（リポジトリのいちばん上は /）。フォルダの中の .kt は、1つずつは入らない。
 * truncated は、GitHub が全部を返さなかった時（とても大きいリポジトリ）に true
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
    const tree = await readTree(repo, branch, token)
    if (!tree) return refuse(404, 'not_found')
    const blobs = tree.entries.filter((entry) => entry.type === 'blob')
    const kotlin = kotlinChoices(blobs.filter((entry) => entry.mode !== LINK_MODE).map((entry) => entry.path))
    const files = [...blobs.map((entry) => entry.path).filter(isFilePath), ...[...kotlin.folders, ...kotlin.files].filter(isKotlinPath)].sort((a, b) =>
      a.localeCompare(b, 'en'),
    )
    return Response.json({ files, truncated: tree.truncated }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return refuseGithub(error)
  }
}

/** Kotlin のフォルダから読むファイルの数の上限（1つずつ GitHub へ読みに行くため） */
export const MAX_FOLDER_FILES = 500

/**
 * GET /api/github/folder?repo=&branch=&path=フォルダの場所。Kotlin のプロジェクトのフォルダの中の、まとめるのに読むファイル。
 * { files: [{ path, sha, size }] }。path は、フォルダからの場所。中身は、sha で /api/github/blob から読む（同じ時の中身がそろう）。
 * フォルダが無い時は、404 と not_found。大きすぎる時（数、合計の大きさ、GitHub が全部を返さない）は、413 と too_large
 */
export async function listFolder(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams
  const repo = params.get('repo') ?? ''
  const branch = params.get('branch') ?? ''
  const path = params.get('path') ?? ''
  if (!isRepoName(repo)) return refuse(400, 'bad_repo')
  if (!isBranchName(branch)) return refuse(400, 'bad_branch')
  if (!isFolderPath(path)) return refuse(400, 'bad_path')
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  try {
    const tree = await readTree(repo, branch, token)
    if (!tree) return refuse(404, 'not_found')
    if (tree.truncated) return refuse(413, 'too_large')
    const prefix = path === '/' ? '' : path
    if (prefix && !tree.entries.some((entry) => entry.type === 'tree' && `${entry.path}/` === prefix)) return refuse(404, 'not_found')
    const files = tree.entries
      .filter((entry) => entry.type === 'blob' && entry.mode !== LINK_MODE && entry.path.startsWith(prefix) && SHA.test(entry.sha))
      .map((entry) => ({ path: entry.path.slice(prefix.length), sha: entry.sha, size: entry.size }))
      .filter((file) => kotlinRole(file.path) !== null)
    // 画像は、まとめる時に base64（約 4/3 倍）になって、2つの名前で2回入るので、その大きさで数える（全部読んでから断らないように）
    const bundledSize = files.reduce((sum, file) => sum + (kotlinRole(file.path) === 'image' ? Math.ceil(file.size / 3) * 8 : file.size), 0)
    if (files.length > MAX_FOLDER_FILES || bundledSize > MAX_FILE_BYTES) return refuse(413, 'too_large')
    return Response.json({ files }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return refuseGithub(error)
  }
}

/** GET /api/github/blob?repo=&sha=。/api/github/folder が返した sha の、中身そのもの */
export async function readBlob(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams
  const repo = params.get('repo') ?? ''
  const sha = params.get('sha') ?? ''
  if (!isRepoName(repo)) return refuse(400, 'bad_repo')
  if (!SHA.test(sha)) return refuse(400, 'bad_path')
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  let raw: Response
  try {
    raw = await readGithubRaw(`${repoPath(repo)}/git/blobs/${sha}`, token)
  } catch (error) {
    return refuseGithub(error)
  }
  return rawResponse(raw, MAX_FILE_BYTES)
}

/** URL の ? の後ろから、出どころを読む。形が違う時は、断る返事 */
function sourceFromQuery(request: Request): GithubSource | Response {
  const params = new URL(request.url).searchParams
  const source = { repo: params.get('repo') ?? '', branch: params.get('branch') ?? '', path: params.get('path') ?? '' }
  if (!isRepoName(source.repo)) return refuse(400, 'bad_repo')
  if (!isBranchName(source.branch)) return refuse(400, 'bad_branch')
  if (!isFilePath(source.path) && !isKotlinFilePath(source.path)) return refuse(400, 'bad_path')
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
  let size: number
  try {
    // 先に、ファイルか（場所が、ファイルの名前のフォルダやリンクでないか）と、大きさを確かめる
    const info = await readInfo(source, token)
    if (!info) return refuse(404, 'not_found')
    if (info.size > MAX_FILE_BYTES) return refuse(413, 'too_large')
    size = info.size
    raw = await readGithubRaw(contentsPath(source), token)
  } catch (error) {
    return refuseGithub(error)
  }
  return rawResponse(raw, size)
}

/** GitHub から読んだ中身を、そのまま端末へ渡す返事。limit バイトを超えたら打ち切る */
function rawResponse(raw: Response, limit: number): Response {
  if (!raw.body) return refuse(404, 'not_found')
  return new Response(raw.body.pipeThrough(limitBytes(limit)), {
    headers: {
      // 中身は、ほかの人が作った物。このサイトの上で開かれても動かないように、種類を決めず、閉じた所に置く
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'Content-Security-Policy': 'sandbox',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  })
}

/** GitHub の側のファイルの様子（JSON）。ファイルでない時（フォルダ、リンク、サブモジュール）は null */
async function readInfo(source: GithubSource, token: string): Promise<{ size: number; sha: string } | null> {
  const info = (await readGithub(contentsPath(source), token)) as { type?: unknown; size?: unknown; sha?: unknown }
  if (Array.isArray(info) || info.type !== 'file' || typeof info.size !== 'number' || typeof info.sha !== 'string') return null
  return { size: info.size, sha: info.sha }
}

/** 流れが limit バイトを超えたら、打ち切る（確かめた後に、GitHub の側で大きくなった時のため） */
function limitBytes(limit: number): TransformStream<Uint8Array, Uint8Array> {
  let seen = 0
  return new TransformStream({
    transform(chunk, controller) {
      seen += chunk.byteLength
      if (seen > limit) controller.error(new Error('github file grew'))
      else controller.enqueue(chunk)
    },
  })
}

/**
 * 版の表に入れる、GitHub から取り込んだ版の出どころ。sha は、版の中身の印。
 * bundled は、Kotlin（端末でまとめた HTML が版になる）。中身は GitHub の物と同じにならないので、sha は、送られた中身から測る
 */
export type CheckedSource = GithubSource & { sha: string; bundled: boolean }

/**
 * 場を作る時・版を足す時に添えられた出どころ（X-Github-Repo、X-Github-Branch、X-Github-Path。どれも encodeURIComponent した物）を確かめる。
 * 添えられていない時は null（端末のファイル）。ログインした人が、GitHub でそのファイル（Kotlin はフォルダも）を見られて、
 * 送られたファイルと、種類と大きさが合う時だけ、出どころとして認める（中身が同じかは、地図を外した後に matchSource で確かめる）。合わない時は、断る返事。
 * Kotlin は、端末でまとめた HTML を送るので、種類が HTML かと、その場所があるかだけを確かめる
 */
export async function checkSource(request: Request, env: Env, upload: { size: number; contentType: string }): Promise<CheckedSource | null | Response> {
  const names = ['X-Github-Repo', 'X-Github-Branch', 'X-Github-Path']
  if (names.every((name) => request.headers.get(name) === null)) return null
  const source = { repo: readHeader(request, names[0]), branch: readHeader(request, names[1]), path: readHeader(request, names[2]) }
  const bundled = isKotlinPath(source.path)
  if (!isRepoName(source.repo) || !isBranchName(source.branch) || (!bundled && !isFilePath(source.path))) return refuse(400, 'bad_source')
  if ((bundled ? HTML_TYPE : fileTypeOfPath(source.path)) !== upload.contentType) return refuse(400, 'bad_source')
  const token = await githubToken(request, env)
  if (!token) return refuse(401, 'not_logged_in')
  let info: { size: number; sha: string } | null
  try {
    if (isFolderPath(source.path)) return (await isFolder(source, token)) ? { ...source, sha: '', bundled } : refuse(404, 'not_found')
    info = await readInfo(source, token)
  } catch (error) {
    return refuseGithub(error)
  }
  if (!info) return refuse(404, 'not_found')
  if (bundled) return { ...source, sha: '', bundled }
  // 端末が読んだ後に、GitHub の側で変わった時（大きさが違う）は、出どころと中身がずれるので、断る
  if (info.size !== upload.size) return refuse(409, 'github_changed')
  return { ...source, sha: info.sha, bundled }
}

/** その場所が、GitHub の側でフォルダか */
async function isFolder(source: GithubSource, token: string): Promise<boolean> {
  const path = source.path === '/' ? '' : `/${encodePath(source.path.slice(0, -1))}`
  return Array.isArray(await readGithub(`${repoPath(source.repo)}/contents${path}?ref=${encodeURIComponent(source.branch)}`, token))
}

/**
 * 送られたファイルの中身の印を、R2 へ流しながら測る。
 * upload.body を、通った分の印を測る流れに入れ替える（呼ぶ側が R2 へ置く）。返す約束は、全部が通った後に、版に残す印。
 * GitHub の側のファイル（source.sha）と違う時は null。Kotlin（bundled）は、比べる相手が無いので、測った印をそのまま返す。
 * 溜めずに測るので、大きいファイルでも Worker の記憶を使い切らない。
 * Workers では、流れを tee() で2つに分けない。部品の地図を外した後の流れ（JS で作った流れ）を分けると、R2 に置く所が終わらない
 */
export function matchSource(upload: { body: ReadableStream<Uint8Array>; size: number }, source: CheckedSource, fixLength: (stream: ReadableStream<Uint8Array>, length: number) => ReadableStream): Promise<string | null> {
  const length = source.bundled ? 40 : source.sha.length
  const keep = (sha: string) => (source.bundled || sha === source.sha ? sha : null)
  const Digest = (crypto as { DigestStream?: typeof DigestStream }).DigestStream
  if (!Digest) {
    // テスト（Node）には DigestStream が無いので、2つに分けて、片方を読み切ってから測る
    const [toStore, toHash] = upload.body.tee()
    upload.body = fixLength(toStore, upload.size)
    return blobShaOfStream(toHash, upload.size, length).then(keep, () => null)
  }
  const hasher = new Digest(algorithmOf(length))
  const writer = hasher.getWriter()
  // 書けなかった時は、hasher.digest が失敗するので、下でまとめて受ける
  writer.write(blobHead(upload.size)).catch(() => {})
  const measure = new TransformStream<Uint8Array, Uint8Array>({
    async transform(chunk, controller) {
      await writer.write(chunk)
      controller.enqueue(chunk)
    },
    flush: () => writer.close(),
  })
  upload.body = fixLength(upload.body.pipeThrough(measure), upload.size)
  return hasher.digest.then(
    (digest) => keep(hex(digest)),
    () => null,
  )
}

/** git の印の付け方。SHA-256 のリポジトリは 64 桁 */
const algorithmOf = (length: number) => (length === 64 ? 'SHA-256' : 'SHA-1')
/** git が、中身の前に付けて測る物 */
const blobHead = (size: number) => new TextEncoder().encode(`blob ${size}\0`)
const hex = (digest: ArrayBuffer) => [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')

/** git がファイルの中身に付ける印（"blob <大きさ>\0" と中身の、SHA-1 か SHA-256）。流れを読み切ってから測る（テストで使う） */
export async function blobShaOfStream(stream: ReadableStream<Uint8Array>, size: number, length: number): Promise<string> {
  const head = blobHead(size)
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  const all = new Uint8Array(head.byteLength + bytes.byteLength)
  all.set(head)
  all.set(bytes, head.byteLength)
  return hex(await crypto.subtle.digest(algorithmOf(length), all))
}
