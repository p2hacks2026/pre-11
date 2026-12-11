// Kotlin の取り込みで、画面（src/）と Worker（worker/）の両方で使う決まり（決まり「Kotlin の取り込み」「ファイルを選ぶ」）。
// 何を読んで、何を読まないかは、zip を選んだ時と、GitHub のフォルダを選んだ時で同じ。

export const KOTLIN_IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
}
const TEXT_EXTENSIONS = new Set(['txt', 'json', 'csv', 'tsv', 'md', 'xml', 'yaml', 'yml'])

/** 読まないフォルダ。build・test・androidTest は決まりのとおり。ほかは、道具が作る物と、Mac の zip に付く物 */
const SKIPPED = /(^|\/)(build|test|androidtest|\.gradle|\.idea|__macosx)\//i

/** 読まない場所か。java/ や kotlin/ より下の build や test は、パッケージの名前なので、読む。Mac の付け足し（._）も読まない */
export function isSkippedPath(path: string): boolean {
  const packages = /(^|\/)(java|kotlin)\//i.exec(path)
  return SKIPPED.test(packages ? path.slice(0, packages.index + packages[0].length) : path) || /(^|\/)\._/.test(path)
}

/** まとめる時に、何として読むか */
export type KotlinRole = 'source' | 'image' | 'strings' | 'text'

/** プロジェクトの中の場所（いちばん上のフォルダからの）の物を、何として読むか。読まない物は null */
export function kotlinRole(path: string): KotlinRole | null {
  if (isSkippedPath(path)) return null
  const lower = path.toLowerCase()
  const base = lower.slice(lower.lastIndexOf('/') + 1)
  const extension = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : ''
  if (extension === 'kt') return 'source'
  if (Object.hasOwn(KOTLIN_IMAGE_TYPES, extension)) return 'image'
  if (/(^|\/)res\/values[^/]*\/strings\.xml$/.test(lower)) return 'strings'
  if (/(^|\/)assets\//.test(lower) && TEXT_EXTENSIONS.has(extension)) return 'text'
  return null
}

const GRADLE_FILES = new Set(['settings.gradle', 'settings.gradle.kts', 'build.gradle', 'build.gradle.kts'])

/**
 * リポジトリの中のファイルの場所の一覧から、Kotlin のプロジェクトのフォルダと、どのフォルダにも入っていない .kt を見つける
 * （仕様書「まだ決めていないこと」の「Kotlin のプロジェクトのフォルダの見分け方」の仮の答え）。
 * フォルダは、終わりに / を付けた場所（リポジトリのいちばん上は /）。入れ子の時は、いちばん上の物だけ
 */
export function kotlinChoices(paths: string[]): { folders: string[]; files: string[] } {
  const visible = paths.filter((path) => !isSkippedPath(path))
  const sources = visible.filter((path) => /\.kt$/i.test(path))
  /** その場所が入っているフォルダ。上から順に、'/', 'a/', 'a/b/' */
  const parents = (path: string) => {
    const parts = path.split('/')
    return ['/', ...parts.slice(0, -1).map((_, index) => `${parts.slice(0, index + 1).join('/')}/`)]
  }
  const withSource = new Set(sources.flatMap(parents))
  const projects = new Set(
    visible
      .filter((path) => GRADLE_FILES.has(path.slice(path.lastIndexOf('/') + 1)))
      .map((path) => parents(path).at(-1) as string)
      .filter((folder) => withSource.has(folder))
      // 読み込みは、選んだフォルダからの場所で読むかを決めるので、ここでも同じ見方をする（kotlin/ の下に置いたプロジェクトで、ずれないように）
      .filter((folder) => {
        const prefix = folder === '/' ? '' : folder
        return sources.some((path) => path.startsWith(prefix) && kotlinRole(path.slice(prefix.length)) === 'source')
      }),
  )
  const folders = [...projects].filter((folder) => !parents(folder.slice(0, -1)).some((above) => above !== folder && projects.has(above)))
  const top = new Set(folders)
  return { folders, files: sources.filter((path) => !parents(path).some((folder) => top.has(folder))) }
}
