import { isFolderPath } from './github.ts'

// 決まり「Web のアプリの組み立て」の、見分け方。一覧（ファイルの場所）だけで決め、中身は読まない。

/** 一度に選べる Web のアプリのフォルダの数 */
export const MAX_WEB_APPS = 3

const MANIFEST = 'package.json'

/**
 * ファイルの場所の一覧から、Web のアプリのフォルダ（同じフォルダに `package.json` と `index.html`。`node_modules` の中は除く）を見つける。
 * 終わりに / を付けた場所（リポジトリのいちばん上は /）。入れ子の物も、それぞれ入る
 */
export function webAppFolders(paths: string[]): string[] {
  const all = new Set(paths)
  return paths
    .filter((path) => (path === MANIFEST || path.endsWith(`/${MANIFEST}`)) && !path.split('/').includes('node_modules'))
    .map((path) => path.slice(0, -MANIFEST.length))
    .filter((prefix) => all.has(`${prefix}index.html`))
    .map((prefix) => prefix || '/')
    .filter(isFolderPath)
}
