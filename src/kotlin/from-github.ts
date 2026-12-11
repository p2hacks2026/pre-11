// GitHub の Kotlin（.kt のファイル1つか、プロジェクトのフォルダ1つ）の今の中身を読み、版にする HTML にする（決まり「ファイルを選ぶ」「Kotlin の取り込み」）。
// 場を作る時と、「GitHub の最新を取り込む」で、同じ関数を使う。読めない時は GithubError、版にできない時は KotlinError を投げる。

import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { type GithubSource, isFolderPath, sourceName } from '../../shared/github.ts'
import { type GithubReads, fetchGithubBlob, fetchGithubFile, fetchGithubFolder } from '../api/github.ts'
import { KotlinError, type KotlinOptions, kotlinFolderToVersionFile, kotlinMessages, kotlinToVersionFile } from './to-version.ts'

/** 同時に読むファイルの数 */
const AT_ONCE = 6

export async function githubKotlinToVersionFile(source: GithubSource, options: KotlinOptions = {}, reads?: GithubReads): Promise<File> {
  const { signal } = options
  if (!isFolderPath(source.path)) return kotlinToVersionFile(await fetchGithubFile(source, signal, reads), options)

  const list = await fetchGithubFolder(source, signal, reads)
  if (list.reduce((sum, file) => sum + file.size, 0) > MAX_FILE_BYTES) throw new KotlinError(kotlinMessages.tooLarge)

  // 1つでも読めなかったら、残りを読むのをやめる
  const stop = new AbortController()
  const abort = () => stop.abort()
  signal?.addEventListener('abort', abort)
  if (signal?.aborted) abort()
  const files = new Array<{ path: string; bytes: Uint8Array }>(list.length)
  let next = 0
  const readNext = async () => {
    while (next < list.length) {
      const index = next++
      const file = list[index]
      files[index] = { path: file.path, bytes: await fetchGithubBlob(source.repo, file, stop.signal) }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, readNext))
  } catch (error) {
    stop.abort()
    throw error
  } finally {
    signal?.removeEventListener('abort', abort)
  }
  return kotlinFolderToVersionFile(sourceName(source), files, options)
}
