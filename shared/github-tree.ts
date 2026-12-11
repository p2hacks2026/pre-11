import { MAX_FILE_BYTES } from './files.ts'
import { isFilePath, isKotlinPath } from './github.ts'
import { kotlinChoices, kotlinRole } from './kotlin.ts'
import { webAppFolders } from './web-app.ts'

// ブランチの中身の一覧（GitHub の git/trees の返事）から、画面に出す物と、Kotlin のフォルダから読む物を決める。
// ログインした人の分は Worker が、ログインしていない人の分は端末が読むので、両方で使う。

export type TreeEntry = { path: string; type: string; mode: string; sha: string; size: number }

/** git の木の中の、ほかの場所を指すだけの物（中身は、指す先の場所の文字） */
const LINK_MODE = '120000'
export const TREE_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

/** git/trees の返事の tree を読む */
export function treeEntries(tree: unknown): TreeEntry[] {
  return (Array.isArray(tree) ? (tree as Record<string, unknown>[]) : []).flatMap((item) =>
    typeof item.path === 'string'
      ? [{ path: item.path, type: String(item.type), mode: String(item.mode ?? ''), sha: String(item.sha ?? ''), size: typeof item.size === 'number' ? item.size : 0 }]
      : [],
  )
}

/**
 * 一覧に出す物。files は、PNG、JPEG、HTML のファイルと、Kotlin（.kt と、終わりに / が付くフォルダ）と、Web のアプリのフォルダの場所（名前の順）。
 * webApps は、そのうちの Web のアプリのフォルダ（同じフォルダが Kotlin のプロジェクトでもある時は、Kotlin）。
 * Kotlin のフォルダの中の .kt と、Web のアプリのフォルダの index.html は、1つずつは入らない
 */
export function listedChoices(entries: TreeEntry[]): { files: string[]; webApps: string[] } {
  const blobs = entries.filter((entry) => entry.type === 'blob')
  const real = blobs.filter((entry) => entry.mode !== LINK_MODE).map((entry) => entry.path)
  const kotlin = kotlinChoices(real)
  const webApps = webAppFolders(real).filter((folder) => !kotlin.folders.includes(folder))
  const hidden = new Set(webApps.map((folder) => `${folder === '/' ? '' : folder}index.html`))
  const files = [
    ...blobs.map((entry) => entry.path).filter((path) => isFilePath(path) && !hidden.has(path)),
    ...[...kotlin.folders, ...kotlin.files].filter(isKotlinPath),
    ...webApps,
  ].sort((a, b) => a.localeCompare(b, 'en'))
  return { files, webApps }
}

/** listedChoices の files だけ */
export const listedFiles = (entries: TreeEntry[]): string[] => listedChoices(entries).files

/** Kotlin のフォルダから読むファイルの数の上限（1つずつ GitHub へ読みに行くため） */
export const MAX_FOLDER_FILES = 500

/**
 * Kotlin のプロジェクトのフォルダの中の、まとめるのに読むファイル。path は、フォルダからの場所。
 * フォルダが無い時は not_found、大きすぎる時（数、合計の大きさ）は too_large
 */
export function folderFiles(entries: TreeEntry[], folder: string): { path: string; sha: string; size: number }[] | 'not_found' | 'too_large' {
  const prefix = folder === '/' ? '' : folder
  if (prefix && !entries.some((entry) => entry.type === 'tree' && `${entry.path}/` === prefix)) return 'not_found'
  const files = entries
    .filter((entry) => entry.type === 'blob' && entry.mode !== LINK_MODE && entry.path.startsWith(prefix) && TREE_SHA.test(entry.sha))
    .map((entry) => ({ path: entry.path.slice(prefix.length), sha: entry.sha, size: entry.size }))
    .filter((file) => kotlinRole(file.path) !== null)
  // 画像は、まとめる時に base64（約 4/3 倍）になって、2つの名前で2回入るので、その大きさで数える（全部読んでから断らないように）
  const bundledSize = files.reduce((sum, file) => sum + (kotlinRole(file.path) === 'image' ? Math.ceil(file.size / 3) * 8 : file.size), 0)
  return files.length > MAX_FOLDER_FILES || bundledSize > MAX_FILE_BYTES ? 'too_large' : files
}
