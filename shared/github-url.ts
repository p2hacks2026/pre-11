import { isRepoName } from './github.ts'

// 決まり「URL で開く」。貼られた GitHub の URL を読む。

/** 貼られた URL の中身。rest は、`tree/` か `blob/` より後ろ（ブランチと、ファイルかフォルダの場所がつながった物） */
export type GithubUrl = { repo: string; rest: string | null }

/**
 * GitHub の URL を読む。受け付けるのは、リポジトリ、`…/tree/…`、`…/blob/…` の3つ。形でない時は null。
 * 頭の https:// と www.、終わりの / と .git、? と # より後ろは、あってもなくてもよい
 */
export function parseGithubUrl(text: string): GithubUrl | null {
  const match = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^?#]*)(?:[?#].*)?$/i.exec(text.trim())
  if (!match) return null
  let parts: string[]
  try {
    parts = match[1].replace(/\/+$/, '').split('/').map(decodeURIComponent)
  } catch {
    return null
  }
  const [owner, name, kind, ...rest] = parts
  const repo = `${owner}/${(name ?? '').replace(/\.git$/i, '')}`
  if (!isRepoName(repo)) return null
  if (kind === undefined) return { repo, rest: null }
  if ((kind !== 'tree' && kind !== 'blob') || rest.length === 0) return null
  return { repo, rest: rest.join('/') }
}

/**
 * rest を、ブランチと、残りの場所に分ける（仕様書「まだ決めていないこと」の仮の答え）。
 * 頭から合うブランチの名前のうち、いちばん長い物をブランチにする。合う物が無い時は null
 */
export function splitBranch(rest: string, branches: string[]): { branch: string; path: string } | null {
  let branch: string | null = null
  for (const name of branches) {
    if ((rest === name || rest.startsWith(`${name}/`)) && name.length > (branch?.length ?? 0)) branch = name
  }
  return branch === null ? null : { branch, path: rest.slice(branch.length + 1) }
}

/** URL が指す場所が、ファイルの一覧にある時は、その一覧の中の書き方で返す。フォルダは、一覧では終わりに / が付く */
export function listedPath(path: string, files: string[]): string | null {
  if (!path) return null
  return files.find((file) => file === path || file === `${path}/`) ?? null
}
