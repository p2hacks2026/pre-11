// GitHub の Processing のスケッチのフォルダの今の中身（直下の .pde と、data の下の画像）を読み、版にする HTML にする（決まり「ファイルを選ぶ」「Processing の取り込み」）。
// 場を作る時と、「GitHub の最新を取り込む」で、同じ関数を使う。読めない時は GithubError、版にできない時は ProcessingError を投げる。

import { type GithubSource, sourceName } from '../../shared/github.ts'
import { GithubError, type GithubReads, fetchGithubFolder, fetchGithubFolderFiles } from '../api/github.ts'
import { processingFilesToVersionFile } from './to-version.ts'

/** スケッチのフォルダの、今の中身を読み、HTML 1つにまとめる。版の名前は、フォルダの名前（いちばん上は、リポジトリの名前） */
export async function githubProcessingToVersionFile(source: GithubSource, options: { signal?: AbortSignal } = {}, reads?: GithubReads): Promise<File> {
  const { signal } = options
  const list = await fetchGithubFolder(source, signal, reads, 'processing')
  const files = await fetchGithubFolderFiles(source.repo, list, signal)
  return processingFilesToVersionFile(sourceName(source), files, options)
}

/**
 * Kotlin のプロジェクトとも Web のアプリとも決まっていない、フォルダの出どころが、Processing のスケッチのフォルダか
 * （「GitHub の最新を取り込む」は、前の版の出どころに、種類が残っていないため、今の中身で決める）。
 * 直下に .kt がある時は Kotlin。そうでなくて、直下に .pde がある時は Processing
 */
export async function isProcessingFolder(source: GithubSource, signal?: AbortSignal, reads?: GithubReads): Promise<boolean> {
  // 画像が多すぎて Kotlin の読み方では大きすぎる時も、Kotlin ではない（Processing の読み方で、改めて数える）
  const kotlin = await fetchGithubFolder(source, signal, reads).catch((error: unknown) => {
    if (error instanceof GithubError && error.reason === 'too_large') return []
    throw error
  })
  if (kotlin.some((file) => /\.kt$/i.test(file.path))) return false
  const processing = await fetchGithubFolder(source, signal, reads, 'processing')
  return processing.some((file) => /\.pde$/i.test(file.path))
}
