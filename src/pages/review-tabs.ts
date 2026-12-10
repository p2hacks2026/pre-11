import type { PlaceTab } from '../api/places.ts'

// 決まり「タブ」: レビューの場に出すタブ。計算だけなので、テストで確かめられる。

/**
 * 出すタブ。今の場のタブの数（解決していない気づきの数）は、手元の数に置き換える
 * （この画面で気づきを置いた・解決した時に、次に場を読むまで待たずに、数が変わるように）。ほかの場の数は、場を読んだ時の物
 */
export function tabsWithCount(tabs: PlaceTab[] | undefined, placeId: string, open: number): PlaceTab[] | undefined {
  return tabs?.map((tab) => (tab.placeId === placeId ? { ...tab, open } : tab))
}
