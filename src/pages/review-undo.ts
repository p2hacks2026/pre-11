// 決まり「描き直し」。置く前の線は、「1つ戻す」を押すと、最後に描いた1本が消える。
// 置いた気づきの線は、置く前の線（Drawing.lines）に入っていないので、消えない（置いた物を消すのは、仕様書の「作らないもの」）。

import type { Drawing } from './review-lines.ts'

/** 「1つ戻す」。置く前の線のうち、最後に描き終えた1本を除く。無い時は、同じ物を返す。なぞっている途中の線は、そのまま */
export function undoLast(state: Drawing): Drawing {
  if (state.lines.length === 0) return state
  return { ...state, lines: state.lines.slice(0, -1) }
}
