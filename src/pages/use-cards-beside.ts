import { useSyncExternalStore } from 'react'

// 幅が広い時（PC と、タブレットの横）は、画面が左、カードの場所が右になる（review-page.module.css の同じ条件。決まり「レビューの場の並び」）。
// 「ぜんぶ開く」「ぜんぶしまう」は、カードの場所が出ている間は、その上の端に置く。出ていない時は、画面の枠の上。どちらに置くかは、この条件で決める。

export const cardsBesideQuery = '(min-width: 900px) and (orientation: landscape)'

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const query = window.matchMedia(cardsBesideQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

const snapshot = () => typeof window !== 'undefined' && window.matchMedia?.(cardsBesideQuery).matches === true

/** カードの場所が、画面の横に並ぶ幅か。matchMedia が無い所（テストなど）は、false（狭い時と同じ） */
export function useCardsBeside(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => false)
}

/**
 * 「ぜんぶしまう」「ぜんぶ開く」を、カードの場所の上の端に置くか。
 * 置く時: 幅が広く（cardsBeside）、カードの場所が出ていて（開いたカードか、置く途中のカードがある = roomy でない）、解決していない気づきがある時。
 * それ以外は、今までどおり、画面の枠の上。
 */
export function switchInCardsPlace(cardsBeside: boolean, roomy: boolean, bulbCount: number): boolean {
  return cardsBeside && !roomy && bulbCount > 0
}
