import { isFolderPath } from './github.ts'

// 決まり「Processing の取り込み」「ファイルを選ぶ」の、GitHub のスケッチのフォルダの見分け方と、フォルダから読む物。
// 一覧（ファイルの場所）だけで決め、中身は読まない。ログインした人の分は Worker が、ログインしていない人の分は端末が使うので、両方で同じ物を使う。

/** スケッチのフォルダから読む物。source は直下の .pde、image は data フォルダ（その下も）の PNG、JPEG、GIF */
export type ProcessingRole = 'source' | 'image'

/** スケッチのフォルダの中の場所（フォルダからの）の物を、何として読むか。読まない物は null */
export function processingRole(path: string): ProcessingRole | null {
  const lower = path.toLowerCase()
  if (!path.includes('/')) return lower.endsWith('.pde') ? 'source' : null
  if (path.startsWith('data/') && /\.(png|jpe?g|gif)$/.test(lower)) return 'image'
  return null
}

/**
 * ファイルの場所の一覧から、Processing のスケッチのフォルダ（直下に .pde が1つ以上あるフォルダ）を見つける。
 * 終わりに / を付けた場所（リポジトリのいちばん上は /）。
 * Kotlin のプロジェクトのフォルダ（kotlinFolders）と、その中のフォルダと、Web のアプリのフォルダ（webApps）と、node_modules の中は、除く
 */
export function processingFolders(paths: string[], kotlinFolders: string[], webApps: string[]): string[] {
  const folders = new Set<string>()
  for (const path of paths) {
    if (!/\.pde$/i.test(path) || path.split('/').includes('node_modules')) continue
    const slash = path.lastIndexOf('/')
    folders.add(slash < 0 ? '/' : path.slice(0, slash + 1))
  }
  const insideKotlin = (folder: string) => kotlinFolders.some((top) => top === '/' || folder.startsWith(top))
  return [...folders].filter((folder) => isFolderPath(folder) && !insideKotlin(folder) && !webApps.includes(folder))
}
