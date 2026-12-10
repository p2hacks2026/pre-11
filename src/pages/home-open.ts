import { normalizePassword } from '../../shared/password.ts'
import { reviewPath } from './new-place.ts'

// 画面「はじめ」で、合言葉を入れて「途中の場を開く」を押した時の判断（決まり「途中の場を開く」）。
// 判断は、画面の部品（HomePage.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const openMessages = {
  notFound: 'その合言葉の場は、ありません',
  failed: '場を開けませんでした',
}

/** 「途中の場を開く」を押した時に、次にする事 */
export type OpenStep =
  /** 文を出して、この画面に残る */
  | { do: 'show'; message: string }
  /** この合言葉で、場を探す */
  | { do: 'find'; password: string }

/** 押した時。合言葉の形（英数字8文字）でない物は、どの場の物でもないので、探さずに文を出す */
export function beforeOpen(input: string): OpenStep {
  const password = normalizePassword(input)
  return password ? { do: 'find', password } : { do: 'show', message: openMessages.notFound }
}

/** 探した後。場が見つかった時は、その場のレビューの場へ。無い時は、進まずに文を出す */
export function afterFind(placeId: string | null): { do: 'go'; to: string } | { do: 'show'; message: string } {
  return placeId ? { do: 'go', to: reviewPath(placeId) } : { do: 'show', message: openMessages.notFound }
}
