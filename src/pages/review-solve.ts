import { messages as placeMessages } from './new-place.ts'
import { afterImportFailed } from './review-latest.ts'

// 解決（決まり「解決」）の、判断と文。画面の部品（SolveFlow.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const solveMessages = {
  failed: '解決にできませんでした',
  // 仕様書に文が無いので、仮の文
  stale: 'ほかの人が画面を新しくしました。「やめる」を押してから、やり直してください',
  notShown: '解決にしました。開き直すと出ます',
}

/** 解決の演出が、消えるまでの長さ（「まだ決めていないこと」の仮の答え「3秒で消える」） */
export const SHOW_MS = 3000

/**
 * 一覧で、その気づきが選ばれているか。人が一覧で押した物（overrides）が先。
 * 押していない気づきは、「解決」を押したカードの気づき（pressed）と、道具の候補（suggested）が選ばれている
 */
export function isChosen(number: number, overrides: ReadonlyMap<number, boolean>, pressed: number, suggested: number[]): boolean {
  return overrides.get(number) ?? (number === pressed || suggested.includes(number))
}

/** 解決にできなかった時に出す文と、「GitHub でログイン」ボタンを出すか。reason は、Worker が返した error の語 */
export function afterSolveFailed(reason: string, github: boolean): { message: string; login: boolean } {
  if (reason === 'stale_version') return { message: solveMessages.stale, login: false }
  if (reason === 'too_large') return { message: placeMessages.tooLarge, login: false }
  if (reason === 'unsupported_type') return { message: placeMessages.nothingChosen, login: false }
  // GitHub から取り込んだ時の理由（変わっていない、ログインが切れた、など）
  if (github && ['not_logged_in', 'unchanged', 'not_found', 'github_changed', 'github_busy', 'rate_limited'].includes(reason)) return afterImportFailed(reason)
  return { message: solveMessages.failed, login: false }
}

/** 中身が同じか（「GitHub の最新を取り込む」で、前に取り込んだ物と比べる） */
export function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false
  const left = new Uint8Array(a)
  const right = new Uint8Array(b)
  return left.every((byte, index) => byte === right[index])
}
