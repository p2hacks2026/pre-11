// 選んだ zip か .kt を、版にするファイル（HTML 1つ）に変える（決まり「Kotlin の取り込み」）。
// 場を作る時と、解決で修正後の画面を「ファイルから選ぶ」時に、同じ関数を使う。
// できた HTML は、HTML の版として送る。出る幅は、いつもスマホの幅（'phone'）。

import { HTML_TYPE, MAX_FILE_BYTES } from '../../shared/files.ts'
import { type StartResult, checkStart } from './check-start.ts'
import { readProject } from './project.ts'
import { BrokenZip, TooLarge } from './zip.ts'

export const kotlinMessages = {
  noSource: 'Kotlin のファイル（.kt）が、見つかりません',
  noEntry: '画面を作る所（Activity、fun App()、@Preview の付いた関数）が、見つかりません',
  cannotRun: (detail: string) => `この Kotlin は、動かせませんでした（${detail}）`,
  tooLarge: 'ファイルが大きすぎます',
}

/** 版にできない。message は、画面にそのまま出す文 */
export class KotlinError extends Error {}

/** Kotlin として選べる名前か（zip のファイル1つか、.kt のファイル1つ） */
export function isKotlinFileName(name: string): boolean {
  return /\.(zip|kt)$/i.test(name)
}

/**
 * 版にする HTML を作る。名前は、選んだファイルの名前のまま。
 * 版にできない時は、KotlinError を投げる。check は、最初の画面が出るかの確かめ方（試験で差し替える）
 */
export async function kotlinToVersionFile(
  file: File,
  { signal, check = checkStart }: { signal?: AbortSignal; check?: (html: Blob, signal?: AbortSignal) => Promise<StartResult> } = {},
): Promise<File> {
  if (file.size > MAX_FILE_BYTES) throw new KotlinError(kotlinMessages.tooLarge)
  const project = await readProject(file.name, new Uint8Array(await file.arrayBuffer())).catch((error: unknown) => {
    if (error instanceof TooLarge) throw new KotlinError(kotlinMessages.tooLarge)
    if (error instanceof BrokenZip) throw new KotlinError(kotlinMessages.cannotRun(`${file.name} を zip として読めません`))
    throw error
  })
  if (project.sources.length === 0) throw new KotlinError(kotlinMessages.noSource)
  // 動かす仕組み（大きい文字）は、Kotlin を選んだ時だけ読み込む
  const { buildKotlinHtml } = await import('./build-html.ts')
  const html = new File([buildKotlinHtml(project, file.name)], file.name, { type: HTML_TYPE })
  if (html.size > MAX_FILE_BYTES) throw new KotlinError(kotlinMessages.tooLarge)
  const result = await check(html, signal)
  if (!result.ok) throw new KotlinError(result.reason === 'no_entry' ? kotlinMessages.noEntry : kotlinMessages.cannotRun(result.detail))
  return html
}
