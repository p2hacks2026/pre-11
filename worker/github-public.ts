import { type GithubSource, encodePath } from '../shared/github.ts'

// ログインしていない人が、公開のリポジトリから場を作る時・最新を取り込む時の、出どころの確かめ（決まり「URL で開く」）。
// 確かめないと、見られないリポジトリを出どころに名乗れてしまう（後で、見られる人が「最新を取り込む」を押すと、その中身が場に出る）。
// Cloudflare Workers の IP は、ほかの利用者と分け合うので、回数の少ない GitHub の API は使わず、
// git が中身を取る時の入口（ブランチの今のコミット）と、raw.githubusercontent.com（中身）を読む。どちらも、公開の物だけが読める。

/** closed は、公開でない（か、無い）。changed は、送られた中身と大きさが違う。busy は、GitHub が読ませない */
export type PublicRefusal = 'closed' | 'not_found' | 'changed' | 'busy'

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
 * git の入口が返す一覧（pkt-line。4桁の16進の長さ＋中身の繰り返し）から、名前が ref の物のコミットを探す。
 * 一覧はとても長いことがあるので、流しながら読み、見つけたら止める
 */
async function findRef(body: ReadableStream<Uint8Array>, ref: string): Promise<string | null> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = new Uint8Array(0)
  for (;;) {
    while (buffer.length >= 4) {
      const length = Number.parseInt(decoder.decode(buffer.subarray(0, 4)), 16)
      if (Number.isNaN(length)) {
        await reader.cancel()
        throw new Error('github refs')
      }
      // 長さ 0000 は区切り
      const size = Math.max(length, 4)
      if (buffer.length < size) break
      const [line] = decoder.decode(buffer.subarray(4, size)).replace(/\n$/, '').split('\0')
      buffer = buffer.subarray(size)
      const space = line.indexOf(' ')
      if (line.slice(space + 1) === ref && space >= 40) {
        await reader.cancel()
        return line.slice(0, space)
      }
    }
    const { done, value } = await reader.read()
    if (done) return null
    const next = new Uint8Array(buffer.length + value.length)
    next.set(buffer)
    next.set(value, buffer.length)
    buffer = next
  }
}

/** git が、ファイルの中身に付ける印（"blob <大きさ>\0" と中身の SHA-1）。大きさが size と違う時は、changed */
async function blobSha(stream: ReadableStream<Uint8Array>, size: number): Promise<string> {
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
    const hasher = new Digest('SHA-1')
    const writer = hasher.getWriter()
    await writer.write(head)
    for await (const chunk of counted) await writer.write(chunk)
    await writer.close()
    digest = await hasher.digest
  } else {
    // テスト（Node）には DigestStream が無い
    const bytes = new Uint8Array(await new Response(counted).arrayBuffer())
    const all = new Uint8Array(head.byteLength + bytes.byteLength)
    all.set(head)
    all.set(bytes, head.byteLength)
    digest = await crypto.subtle.digest('SHA-1', all)
  }
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * 出どころが、公開のリポジトリの、そのブランチに今あるかを確かめる。呼ぶ前に、出どころの形を確かめておくこと。
 * kind が file の時は、大きさが size と同じかも見て、中身の印を返す。
 * kotlin-file と folder は、端末でまとめた HTML が版になるので、あるかだけを見る（印は空）
 */
export async function checkPublicSource(source: GithubSource, kind: 'file' | 'kotlin-file' | 'folder', size: number): Promise<{ sha: string } | PublicRefusal> {
  const [owner, name] = source.repo.split('/').map(encodeURIComponent)
  try {
    const refs = await read(`https://github.com/${owner}/${name}.git/info/refs?service=git-upload-pack`)
    if (!refs?.body) return 'closed'
    const commit = await findRef(refs.body, `refs/heads/${source.branch}`)
    if (!commit) return 'not_found'
    const raw = (path: string, method?: string) => read(`https://raw.githubusercontent.com/${owner}/${name}/${commit}/${encodePath(path)}`, method)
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
