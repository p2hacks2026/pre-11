import { type GithubSource, isFolderPath, isKotlinFilePath, sourceName } from '../../shared/github.ts'
import type { Version } from '../api/places.ts'

// 画面「GitHub から選ぶ」の、一覧の絞り込みと、「＋」から来た時に覚えているリポジトリとブランチ。

/** 一覧に出す名前。リポジトリのいちばん上のフォルダは、/ だけでは分からないので、リポジトリの名前で出す */
export function choiceLabel(path: string, repo: string): string {
  return path === '/' ? `${sourceName({ repo, path })}（いちばん上のフォルダ）` : path
}

/** 一覧で、Kotlin を見分けるための印。画像と HTML は null */
export function choiceKind(path: string): string | null {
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
