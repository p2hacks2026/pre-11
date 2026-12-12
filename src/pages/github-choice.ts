import { type GithubSource, isFolderPath, isKotlinFilePath, sourceName } from '../../shared/github.ts'
import { MAX_WEB_APPS } from '../../shared/web-app.ts'
import type { Version } from '../api/places.ts'

// 画面「GitHub から選ぶ」の、一覧の絞り込みと、「＋」から来た時に覚えているリポジトリとブランチ。

/** 一覧に出す名前。リポジトリのいちばん上のフォルダは、/ だけでは分からないので、リポジトリの名前で出す */
export function choiceLabel(path: string, repo: string): string {
  return path === '/' ? `${sourceName({ repo, path })}（いちばん上のフォルダ）` : path
}

/** Web のアプリのフォルダを4つ以上選んで「取り込む」を押した時の文（決まり「Web のアプリの組み立て」） */
export const TOO_MANY_WEB_APPS = `Web のアプリは、一度に${MAX_WEB_APPS}つまで選べます`

/** 選んだ物を、取り込めない時の文。取り込める時は '' */
export function refuseImport(selected: string[], webApps: string[]): string {
  return selected.filter((path) => webApps.includes(path)).length > MAX_WEB_APPS ? TOO_MANY_WEB_APPS : ''
}

/** 一覧で、Kotlin と Web のアプリと Processing を見分けるための印。画像と HTML は null */
export function choiceKind(path: string, webApps: string[] = [], processing: string[] = []): string | null {
  if (webApps.includes(path)) return 'Web のアプリ'
  if (processing.includes(path)) return 'Processing'
  if (isFolderPath(path)) return 'Kotlin のプロジェクト'
  return isKotlinFilePath(path) ? 'Kotlin' : null
}

/** 打った文字を含む名前（英字の大文字と小文字、前後の空白は気にしない）。何も打っていない時は、全部。text は、比べる文字（画面に出る名前） */
export function matchingNames(names: string[], query: string, text: (name: string) => string = (name) => name): string[] {
  const wanted = query.trim().toLowerCase()
  return wanted ? names.filter((name) => text(name).toLowerCase().includes(wanted)) : names
}

/** 候補に出す名前。打った文字を含む物に、いつも残す物（keep。既定のブランチや、選んでいる物）を足して、元の並びで返す */
export function shownNames(names: string[], query: string, keep: (string | null)[], text?: (name: string) => string): string[] {
  const matched = new Set(matchingNames(names, query, text))
  return names.filter((name) => matched.has(name) || keep.includes(name))
}

/**
 * 「＋」から来た時に、初めから選ぶブランチ。選んでいるリポジトリが元の場の物（英字の大文字と小文字は気にしない）で、
 * そのブランチが今もある時だけ。そうでない時は null（既定のブランチ）
 */
export function fromBranchOf(from: GithubSource | null, repo: string | null, branches: string[]): string | null {
  if (!from || repo?.toLowerCase() !== from.repo.toLowerCase()) return null
  return branches.includes(from.branch) ? from.branch : null
}

/** いちばん新しい「GitHub から取り込んだ版」の出どころ。GitHub の版が無い場は null。versions は古い順 */
export function latestGithubSource(versions: Version[]): GithubSource | null {
  return [...versions].reverse().find((version) => version.github)?.github ?? null
}

/** 「取り込む」で渡す出どころ。選んだ順ではなく、一覧の順（タブの並びになる）。Web のアプリと Processing のフォルダには、印を付ける */
export function chosenSources(repo: string, branch: string, files: string[], selected: string[], webApps: string[], processing: string[] = []): GithubSource[] {
  return files
    .filter((path) => selected.includes(path))
    .map((path) => ({ repo, branch, path, ...(webApps.includes(path) ? { webApp: true } : processing.includes(path) ? { processing: true } : {}) }))
}
