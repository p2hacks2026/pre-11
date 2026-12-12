import { MAX_FILE_BYTES } from '../shared/files.ts'
import { type GithubSource, encodePath, fileTypeOfPath, isBranchName, isRepoName } from '../shared/github.ts'

// ログインしていない人が、公開のリポジトリから場を作る時・最新を取り込む時の、出どころの確かめ（決まり「URL で開く」）。
// 確かめないと、見られないリポジトリを出どころに名乗れてしまう（後で、見られる人が「最新を取り込む」を押すと、その中身が場に出る）。
// Cloudflare Workers の IP は、ほかの利用者と分け合うので、回数の少ない GitHub の API は使わず、
// git が中身を取る時の入口（ブランチの今のコミット）と、raw.githubusercontent.com（中身）を読む。どちらも、公開の物だけが読める。

/** closed は、公開でない（か、無い）。changed は、送られた中身と大きさが違う。busy は、GitHub が読ませない */
export type PublicRefusal = 'closed' | 'not_found' | 'changed' | 'too_large' | 'busy'

/** git の入口の一覧を読む量の上限（ブランチ1つは約 80 バイトなので、数万本まで） */
export const MAX_REFS_BYTES = 4 * 1024 * 1024
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

class Refused extends Error {
  readonly reason: PublicRefusal
  constructor(reason: PublicRefusal) {
    super(reason)
    this.reason = reason
  }
}

/** GitHub は、User-Agent の無い問い合わせを断る。git の入口は、git の名前を見る */
const HEADERS = { 'User-Agent': 'git/pre-11' }
/** Kotlin のプロジェクトのフォルダの直下に、どれかがある（shared/kotlin.ts の見分け方と同じ） */
const GRADLE_FILES = ['settings.gradle.kts', 'settings.gradle', 'build.gradle.kts', 'build.gradle']

async function read(url: string, method = 'GET'): Promise<Response | null> {
  const response = await fetch(url, { method, headers: HEADERS })
  if (response.ok) return response
  await response.body?.cancel()
  if (response.status === 403 || response.status === 429) throw new Refused('busy')
  if (response.status === 401 || response.status === 404) return null
  throw new Error(`github public ${response.status}`)
}

/**
 * git の入口が返す一覧（pkt-line。4桁の16進の長さ＋中身の繰り返し）から、名前が ref（refs/heads/…）の物のコミットを探す。
 * 一覧はとても長いことがあるので、流しながら読み、見つけた時、ブランチの所が終わった時（一覧は名前の順なので、
 * この後に refs/heads/ は来ない）、MAX_REFS_BYTES を超えた時に止める
 */
async function findRef(body: ReadableStream<Uint8Array>, ref: string): Promise<string | null> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = new Uint8Array(0)
  let total = 0
  const stop = async (commit: string | null) => {
    await reader.cancel()
    return commit
  }
  for (;;) {
    while (buffer.length >= 4) {
      const head = decoder.decode(buffer.subarray(0, 4))
      if (!/^[0-9a-f]{4}$/i.test(head)) {
        await reader.cancel()
        throw new Error('github refs')
      }
      // 長さ 0000 は区切り
      const size = Math.max(Number.parseInt(head, 16), 4)
      if (buffer.length < size) break
      const [line] = decoder.decode(buffer.subarray(4, size)).replace(/\n$/, '').split('\0')
      buffer = buffer.subarray(size)
      const space = line.indexOf(' ')
      const name = line.slice(space + 1)
      const commit = line.slice(0, space)
      if (name === ref && COMMIT.test(commit)) return stop(commit)
      if (name.startsWith('refs/') && !name.startsWith('refs/heads/') && name > 'refs/heads/') return stop(null)
    }
    const { done, value } = await reader.read()
    if (done) return null
    total += value.length
    if (total > MAX_REFS_BYTES) return stop(null)
    const next = new Uint8Array(buffer.length + value.length)
    next.set(buffer)
    next.set(value, buffer.length)
    buffer = next
  }
}

/** git が、ファイルの中身に付ける印（"blob <大きさ>\0" と中身の SHA-1。組み立ての結果の印は SHA-256）。大きさが size と違う時は、changed */
export async function blobSha(stream: ReadableStream<Uint8Array>, size: number, algorithm: 'SHA-1' | 'SHA-256' = 'SHA-1'): Promise<string> {
  const head = new TextEncoder().encode(`blob ${size}\0`)
  let seen = 0
  const count = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      seen += chunk.byteLength
      if (seen > size) controller.error(new Refused('changed'))
      else controller.enqueue(chunk)
    },
    flush(controller) {
      if (seen !== size) controller.error(new Refused('changed'))
    },
  })
  const counted = stream.pipeThrough(count)
  const Digest = (crypto as { DigestStream?: typeof DigestStream }).DigestStream
  let digest: ArrayBuffer
  if (Digest) {
    // 溜めずに測る（大きいファイルでも、Worker の記憶を使い切らない）
    const hasher = new Digest(algorithm)
    const writer = hasher.getWriter()
    // 途中でやめた時に、受け手の無い失敗にならないように（失敗は、下の流れから投げられる）
    hasher.digest.catch(() => {})
    try {
      await writer.write(head)
      for await (const chunk of counted) await writer.write(chunk)
      await writer.close()
    } catch (error) {
      await writer.abort(error).catch(() => {})
      throw error
    }
    digest = await hasher.digest
  } else {
    // テスト（Node）には DigestStream が無い
    const bytes = new Uint8Array(await new Response(counted).arrayBuffer())
    const all = new Uint8Array(head.byteLength + bytes.byteLength)
    all.set(head)
    all.set(bytes, head.byteLength)
    digest = await crypto.subtle.digest(algorithm, all)
  }
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** . や .. や空の部分が無い場所か（URL に入れた時に、別の所を指さないように） */
function isPlainPath(path: string): boolean {
  // oxlint-disable-next-line no-control-regex
  if (path.length < 1 || path.length > 1024 || /[\x00-\x1f\x7f]/.test(path)) return false
  return !path.split('/').some((part) => part === '' || part === '.' || part === '..')
}

/** 出どころの形が、kind に合うか */
function isSourceShape({ repo, branch, path }: GithubSource, kind: PublicKind): boolean {
  if (!isRepoName(repo) || !isBranchName(branch)) return false
  if (kind === 'folder' || kind === 'processing-folder') return path === '/' || (path.endsWith('/') && isPlainPath(path.slice(0, -1)))
  return isPlainPath(path) && (kind === 'file' ? fileTypeOfPath(path) !== null : /\.kt$/i.test(path))
}

/** 確かめる出どころの種類。processing-folder は、Processing のスケッチのフォルダ */
export type PublicKind = 'file' | 'kotlin-file' | 'folder' | 'processing-folder'

/** 公開のリポジトリの、ブランチの今のコミット。raw は、そのコミットの中のファイルを読む（無い時は null） */
async function openBranch(repo: string, branch: string) {
  const [owner, name] = repo.split('/').map(encodeURIComponent)
  const refs = await read(`https://github.com/${owner}/${name}.git/info/refs?service=git-upload-pack`)
  if (!refs?.body) throw new Refused('closed')
  const commit = await findRef(refs.body, `refs/heads/${branch}`)
  if (!commit) throw new Refused('not_found')
  const raw = (path: string, method?: string) => read(`https://raw.githubusercontent.com/${owner}/${name}/${commit}/${encodePath(path)}`, method)
  return { commit, raw }
}

/**
 * 公開のリポジトリの、Web のアプリのフォルダ（直下に package.json と index.html がある）の、ブランチの今のコミット（決まり「Web のアプリの組み立て」）。
 * path は、終わりが / のフォルダの場所（いちばん上は /）
 */
export async function publicWebApp({ repo, branch, path }: GithubSource): Promise<{ commit: string } | PublicRefusal> {
  if (!isSourceShape({ repo, branch, path }, 'folder')) return 'not_found'
  try {
    const { commit, raw } = await openBranch(repo, branch)
    const folder = path === '/' ? '' : path
    for (const file of ['package.json', 'index.html']) if (!(await raw(`${folder}${file}`, 'HEAD'))) return 'not_found'
    // 組み立ての設定は、40 桁のコミットを受け取る
    return commit.length === 40 ? { commit } : 'not_found'
  } catch (error) {
    if (error instanceof Refused) return error.reason
    throw error
  }
}

/**
 * 出どころが、公開のリポジトリの、そのブランチに今あるかを確かめる。出どころの形が違う時は not_found。
 * kind が file の時は、大きさが size と同じかも見て、中身の印を返す。
 * kotlin-file と folder は、端末でまとめた HTML が版になるので、あるかだけを見る（印は空）。
 * processing-folder も、同じに HTML が版になる。raw ではフォルダの中身の一覧を読めないので、リポジトリが公開で、ブランチがある事だけを見る
 * （直下に .pde があるかは、端末が一覧を読む時に見る。無い時は、場の版にならない）
 */
export async function checkPublicSource(source: GithubSource, kind: PublicKind, size: number): Promise<{ sha: string } | PublicRefusal> {
  if (!isSourceShape(source, kind)) return 'not_found'
  // 大きさは呼ぶ側が言う値なので、読む前に上限を確かめる（言われた大きさより長くは読まない）
  if (kind === 'file' && size > MAX_FILE_BYTES) return 'too_large'
  try {
    const { raw } = await openBranch(source.repo, source.branch)
    if (kind === 'processing-folder') return { sha: '' }
    if (kind === 'folder') {
      const folder = source.path === '/' ? '' : source.path
      for (const gradle of GRADLE_FILES) if (await raw(`${folder}${gradle}`, 'HEAD')) return { sha: '' }
      return 'not_found'
    }
    const file = await raw(source.path, kind === 'file' ? 'GET' : 'HEAD')
    if (!file) return 'not_found'
    if (kind === 'kotlin-file') return { sha: '' }
    if (!file.body) return 'not_found'
    return { sha: await blobSha(file.body, size) }
  } catch (error) {
    if (error instanceof Refused) return error.reason
    throw error
  }
}
