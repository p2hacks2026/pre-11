import type { Version } from '../api/places.ts'
import { historyWhen } from './history-rows.ts'

// 決まり「版の出どころ」。GitHub から取り込んだ版に、リポジトリの名前、ブランチ、ファイルの場所、取り込んだ時刻を出す。

export type VersionSourceText = { repo: string; branch: string; path: string; when: string; /** 移った先の画面のタブの版だけ（決まり「移った先の画面」） */ screen?: string }

/** 版の出どころの文。端末のファイルの版は null（出さない） */
export function versionSource(version: Pick<Version, 'github' | 'createdAt'> | null | undefined): VersionSourceText | null {
  if (!version?.github) return null
  return {
    repo: version.github.repo,
    branch: `ブランチ ${version.github.branch}`,
    // Kotlin のフォルダは、終わりに / が付く。リポジトリのいちばん上は / だけなので、言葉を添える
    path: version.github.path === '/' ? '/（いちばん上のフォルダ）' : version.github.path,
    when: `${historyWhen(version.createdAt)} に取り込み`,
    ...(version.github.screen ? { screen: `画面 ${version.github.screen}` } : {}),
  }
}
