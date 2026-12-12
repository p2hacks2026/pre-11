import { HTML_TYPE } from './files.ts'

// 画面と Worker の両方で使う、GitHub から取り込む物の決まり（決まり「ファイルを選ぶ」）。
// リポジトリの名前、ブランチ、ファイルの場所は、外から来る値なので、形を確かめてから GitHub への URL に入れる。

/** GitHub から取り込むファイルの出どころ。repo は「持ち主/名前」。webApp は、Web のアプリのフォルダ（組み立てて版にする）の時だけ true */
export type GithubSource = {
  repo: string
  branch: string
  path: string
  webApp?: boolean
  /** Processing のスケッチのフォルダ（端末で HTML 1つにまとめて版にする。決まり「Processing の取り込み」）の時だけ true */
  processing?: boolean
  /** Web のアプリの、移った先の画面のタブの版だけ。画面の path（`/cart`。決まり「移った先の画面」） */
  screen?: string
}

/** 画面の path として通すか（`/` で始まり、`?` と `#` と空白と制御文字を含まない。アプリの中の URL の path） */
export function isScreenPath(value: string): boolean {
  // 制御文字と空白は、path に使えない（わざと制御文字を探す）
  // oxlint-disable-next-line no-control-regex
  if (value.length < 1 || value.length > 512 || !value.startsWith('/') || value.startsWith('//') || /[\x00-\x20\x7f?#\\]/.test(value)) return false
  // 枠の中で、URL として読み直しても変わらない形だけ（/a/../b や /a/./b は、/b に直されて、タブが重複するため）
  try {
    return new URL(value, 'http://app.invalid').pathname === value
  } catch {
    return false
  }
}

/** 「持ち主/名前」の形か（GitHub の名前に使える文字だけ。.. のような、別の所を指す名前は通さない） */
export function isRepoName(value: string): boolean {
  const match = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/.exec(value)
  return Boolean(match) && match?.[2] !== '.' && match?.[2] !== '..'
}

/** ブランチの名前として通すか（git の名前の決まりのうち、URL を書き換えられる物を通さない） */
export function isBranchName(value: string): boolean {
  if (value.length < 1 || value.length > 255) return false
  // 制御文字と空白は、名前に使えない（わざと制御文字を探す）
  // oxlint-disable-next-line no-control-regex
  if (/[\x00-\x20\x7f~^:?*[\\]/.test(value)) return false
  if (value.startsWith('/') || value.endsWith('/') || value.startsWith('-') || value.endsWith('.')) return false
  return !value.includes('..') && !value.includes('//') && !value.includes('@{')
}

/** 取り込めるファイルの種類を、ファイルの場所の終わりから決める。PNG、JPEG、HTML でない時は null */
export function fileTypeOfPath(path: string): string | null {
  if (/\.png$/i.test(path)) return 'image/png'
  if (/\.jpe?g$/i.test(path)) return 'image/jpeg'
  if (/\.html?$/i.test(path)) return HTML_TYPE
  return null
}

/** リポジトリの中の場所の形か（.. で外を指す物は通さない） */
function isPlainPath(value: string): boolean {
  // 制御文字は、場所に使えない（わざと制御文字を探す）
  // oxlint-disable-next-line no-control-regex
  if (value.length < 1 || value.length > 1024 || /[\x00-\x1f\x7f]/.test(value)) return false
  return !value.split('/').some((part) => part === '' || part === '.' || part === '..')
}

/** リポジトリの中の、画像か HTML のファイルの場所として通すか（取り込めない種類は通さない） */
export function isFilePath(value: string): boolean {
  return isPlainPath(value) && fileTypeOfPath(value) !== null
}

/** フォルダ（Kotlin のプロジェクトか、Web のアプリ）の場所の形か。フォルダは、終わりに / を付ける（リポジトリのいちばん上は /） */
export function isFolderPath(value: string): boolean {
  return value === '/' || (value.endsWith('/') && isPlainPath(value.slice(0, -1)))
}

/** .kt のファイルの場所か */
export function isKotlinFilePath(value: string): boolean {
  return isPlainPath(value) && /\.kt$/i.test(value)
}

/** Kotlin として取り込む場所（フォルダか .kt のファイル）か。版は、端末でまとめた HTML になる */
export function isKotlinPath(value: string): boolean {
  return isFolderPath(value) || isKotlinFilePath(value)
}

/** 出どころ全部が、決めた形か */
export function isGithubSource(value: unknown): value is GithubSource {
  const source = value as Partial<GithubSource> | null
  return (
    typeof source?.repo === 'string' &&
    typeof source.branch === 'string' &&
    typeof source.path === 'string' &&
    isRepoName(source.repo) &&
    isBranchName(source.branch) &&
    (source.webApp
      ? source.webApp === true && !source.processing && isFolderPath(source.path)
      : source.processing
        ? source.processing === true && isFolderPath(source.path)
        : isFilePath(source.path) || isKotlinPath(source.path))
  )
}

/** Kotlin として取り込む出どころか（フォルダの場所は、Web のアプリと Processing の時もあるので、場所だけでは決めない） */
export function isKotlinSource(source: Pick<GithubSource, 'path' | 'webApp' | 'processing'>): boolean {
  return !source.webApp && !source.processing && isKotlinPath(source.path)
}

/** ファイルの場所の、いちばん後ろ（ファイルの名前） */
export function fileNameOfPath(path: string): string {
  return path.split('/').at(-1) ?? path
}

/** 版の名前。ファイルはファイルの名前、フォルダはフォルダの名前（リポジトリのいちばん上の時は、リポジトリの名前） */
export function sourceName({ repo, path }: Pick<GithubSource, 'repo' | 'path'>): string {
  if (path === '/') return fileNameOfPath(repo)
  return fileNameOfPath(isFolderPath(path) ? path.slice(0, -1) : path)
}

/** ファイルの場所を、URL に入れる形にする（区切りの / は残し、それぞれを encodeURIComponent する） */
export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}
