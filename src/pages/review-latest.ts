import type { GithubSource } from '../../shared/github.ts'
import type { Version } from '../api/places.ts'
import { messages as placeMessages } from './new-place.ts'

// 解決の「GitHub の最新を取り込む」で、何をするかの判断（決まり「最新を取り込む」）。
// 判断は、画面の部品（SolveFlow.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const messages = {
  unchanged: '変わっていません',
  notFound: placeMessages.githubNotFound,
  login: placeMessages.githubLogin,
  tooLarge: placeMessages.tooLarge,
  // 仕様書に文が無いので、仮の文
  changed: 'GitHub の側でファイルが変わりました。もう一度押してください',
  failed: '最新を取り込めませんでした',
}

/** 取り込む元。いちばん新しい「GitHub から取り込んだ版」の出どころ。GitHub から取り込んだ版が無い場は null（ボタンを出さない） */
export function latestSource(versions: Pick<Version, 'github'>[]): GithubSource | null {
  for (let index = versions.length - 1; index >= 0; index--) {
    const github = versions[index].github
    if (github) return github
  }
  return null
}

/** 取り込めなかった時に出す文と、「GitHub でログイン」ボタンを出すか。reason は、Worker が返した error の語 */
export function afterImportFailed(reason: string): { message: string; login: boolean } {
  if (reason === 'not_logged_in') return { message: messages.login, login: true }
  if (reason === 'unchanged') return { message: messages.unchanged, login: false }
  if (reason === 'not_found') return { message: messages.notFound, login: false }
  if (reason === 'too_large') return { message: messages.tooLarge, login: false }
  if (reason === 'github_changed') return { message: messages.changed, login: false }
  if (reason === 'github_busy') return { message: placeMessages.githubBusy, login: false }
  if (reason === 'rate_limited') return { message: placeMessages.githubRateLimited, login: true }
  return { message: messages.failed, login: false }
}
