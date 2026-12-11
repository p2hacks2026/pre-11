import { sourceName } from '../../shared/github.ts'
import { BuildError } from '../api/builds.ts'
import { messages as placeMessages } from './new-place.ts'
import { messages as latestMessages } from './review-latest.ts'

// 決まり「Web のアプリの組み立て」の、画面に出す文（新しく始める画面と、解決の「GitHub の最新を取り込む」で使う）。

export const buildMessages = {
  notPublic: '公開のリポジトリだけ、組み立てられます',
  /** log は、組み立ての記録の終わりの方（300文字まで） */
  failed: (log: string) => (log ? `組み立てに失敗しました（${log}）` : '組み立てに失敗しました'),
  timeout: '組み立てが、時間内に終わりませんでした',
  busy: '組み立てが混んでいます。しばらくしてから、もう一度押してください',
  notConfigured: 'この置き場所では、組み立てを使えません',
}

/** 待つ間の文。names は、版の名前 */
export const buildingText = (names: string[]) => `${names.join('、')} を組み立てています（1〜3分）`

function reasonText({ reason, log }: BuildError, fallback: string): string {
  if (reason === 'not_public') return buildMessages.notPublic
  if (reason === 'build_failed') return buildMessages.failed(log.trim())
  if (reason === 'timeout') return buildMessages.timeout
  if (reason === 'build_busy') return buildMessages.busy
  if (reason === 'build_not_configured') return buildMessages.notConfigured
  if (reason === 'too_large') return placeMessages.tooLarge
  if (reason === 'not_found') return placeMessages.githubNotFound
  if (reason === 'github_busy') return placeMessages.githubBusy
  if (reason === 'rate_limited') return placeMessages.githubRateLimited
  return fallback
}

/** 組み立てられなかった時の文。頭に「◯◯: 」（版の名前）が付く。組み立ての失敗でない時は、fallback */
export function buildFailureText(error: unknown, fallback: string): string {
  return error instanceof BuildError ? `${sourceName(error.source)}: ${reasonText(error, fallback)}` : fallback
}

/** 「GitHub の最新を取り込む」で、組み立てられなかった時の文と、「GitHub でログイン」ボタンを出すか */
export function afterBuildFailed(error: BuildError): { message: string; login: boolean } {
  if (error.reason === 'unchanged') return { message: latestMessages.unchanged, login: false }
  return { message: buildFailureText(error, latestMessages.failed), login: error.reason === 'rate_limited' }
}
