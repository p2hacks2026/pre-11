import { messages as placeMessages } from './new-place.ts'

// 画面「GitHub から選ぶ」の、URL で開く時の文（決まり「URL で開く」）。

export const NOT_GITHUB_URL = 'GitHub のリポジトリの URL を貼ってください'
export const CANNOT_OPEN = 'そのリポジトリは、開けません'
export const GITHUB_BUSY = placeMessages.githubRateLimited

/** URL で開いたリポジトリのブランチを読めなかった時の文。reason は、src/api の GithubError の語 */
export function openFailedMessage(reason: string): string {
  if (reason === 'rate_limited') return GITHUB_BUSY
  if (reason === 'closed' || reason === 'not_found' || reason === 'not_logged_in') return CANNOT_OPEN
  if (reason === 'github_busy') return placeMessages.githubBusy
  // 仕様書に文が無いので、仮の文
  return 'GitHub を読めませんでした'
}
