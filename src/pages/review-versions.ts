import type { HtmlWidth } from '../../shared/files.ts'
import type { Version } from '../api/places.ts'
import { messages as placeMessages, refuseReason } from './new-place.ts'

// 解決の「ファイルから選ぶ」で、選んだ時に何をするかの判断と、足す HTML の幅（決まり「解決」「版」）。
// 判断は、画面の部品（SolveFlow.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const messages = {
  nothingChosen: placeMessages.nothingChosen,
  tooLarge: placeMessages.tooLarge,
}

type ChosenFile = { size: number; type: string; name?: string }

/** 「ファイルから選ぶ」で選んだ後に、次にする事 */
export type AddStep<F> =
  /** 文を出して、送らない */
  | { do: 'show'; message: string }
  /** 名前を入れる画面へ移る */
  | { do: 'go'; to: string }
  /** 修正後の画面にして、「解決する気づきを選ぶ」へ */
  | { do: 'send'; file: F; name: string }

/** 選んだ時。受け取れないファイル（画像と HTML のほか、上限より大きい物）は、送らずに文を出す。名前の無い端末は、名前を入れる画面へ */
export function beforeAdd<F extends ChosenFile>(file: F | null, name: string): AddStep<F> {
  const reason = refuseReason(file)
  if (reason || !file) return { do: 'show', message: reason ?? messages.nothingChosen }
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', file, name: name.trim() }
}

/**
 * 足す HTML の出る幅。場の中の、いちばん新しい HTML の版と同じ幅にする（直す前と後で、同じ幅で見比べられるように）。
 * HTML の版が無い時は、スマホの幅（場を作る時の最初の選び方と同じ）
 */
export function htmlWidthFor(versions: Version[]): HtmlWidth {
  for (let index = versions.length - 1; index >= 0; index--) {
    const version = versions[index]
    if (version.kind === 'html') return version.htmlWidth ?? 'phone'
  }
  return 'phone'
}
