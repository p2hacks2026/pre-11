import type { PlaceTab } from '../api/places.ts'

// 決まり「移った先の画面」: Web のアプリの版で、アプリの中の URL の path が変わった時に、どうするかを決める。
// 画面は、URL の path（`?` と `#` から後ろを除いた物）で見分ける。元のタブの画面は `/`。

/** 移った先で、すること */
export type ScreenTarget =
  /** 何もしない（Web のアプリの版でない時） */
  | { do: 'ignore' }
  /** 今のタブのまま（出ている画面と同じ path の時。移った状態を終える） */
  | { do: 'stay' }
  /** そのタブ（場）に替える */
  | { do: 'switch'; placeId: string }
  /** 替わらず、触った状態にして、「気づきを追加」でタブを作れるようにする */
  | { do: 'moved' }

const sameApp = (a: NonNullable<PlaceTab['app']>, b: NonNullable<PlaceTab['app']>) => a.repo === b.repo && a.branch === b.branch && a.path === b.path

/**
 * path へ移った時に、すること。tabs は、つながった場のタブ（作った順）。currentPlaceId は、今見ている場。
 * 同じアプリ（同じリポジトリ、ブランチ、フォルダ）のタブに、同じ path のタブがあれば、そこへ替える。同じ path のタブが2つある時は、作った順で先の方
 */
export function screenTarget(path: string, tabs: readonly PlaceTab[], currentPlaceId: string): ScreenTarget {
  const here = tabs.find((tab) => tab.placeId === currentPlaceId)
  if (!here?.app) return { do: 'ignore' }
  const target = tabs.find((tab) => tab.app && sameApp(tab.app, here.app!) && (tab.screen ?? '/') === path)
  // 今のタブの画面と同じ path の時も、同じ path のタブが先にあれば、そこへ替わる（今のタブが先なら、そのまま）
  if (!target) return { do: 'moved' }
  return target.placeId === currentPlaceId ? { do: 'stay' } : { do: 'switch', placeId: target.placeId }
}

/** 「画面を移りました…」の文（◯◯ は、移った先の path） */
export const screenMessages = {
  moved: (path: string) => `画面を移りました（${path.length > 60 ? `${path.slice(0, 60)}…` : path}）。「気づきを追加」を押すと、この画面のタブができます`,
  making: 'この画面のタブを作っています…',
  failed: 'この画面のタブを作れませんでした。もう一度「気づきを追加」を押してください',
}
