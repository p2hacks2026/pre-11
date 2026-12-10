import type { NoticeInput } from '../../shared/notices.ts'
import type { Notice } from '../api/places.ts'
import type { Drawing, Line, Point } from './review-lines.ts'

// レビューの場で、気づきを置く時の判断（決まり「気づきの置き方」）。
// 判断は、画面の部品（ReviewPage.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const messages = {
  failed: '気づきを置けませんでした',
  // 描いた後に、ほかの人が版を足した時（仕様書に文が無いので、仮の文）
  stale: '新しい版があります。開き直してから置いてください',
}

/** 「気づきとして置く」を押した時に、次にする事 */
export type PlaceStep =
  /** 何もしない（線が1本も無い時、場が無い時、置いている途中の時） */
  | { do: 'none' }
  /** 別の画面へ移る */
  | { do: 'go'; to: string }
  /** 気づきを送って、置く */
  | { do: 'send'; notice: NoticeInput; name: string }

/**
 * 「気づきとして置く」を押した時。
 * lines は置く前の線、sketch はミニスペースの絵、word は一言、name は端末が覚えている名前、hasPlace は場を読めたか、placing は置いている途中か
 */
export function beforePlace(input: { lines: Line[]; sketch: Line[]; word: string; name: string; hasPlace: boolean; placing: boolean }): PlaceStep {
  const { lines, sketch, word, name, hasPlace, placing } = input
  // 線が1本も無い時は、気づきは置かれない
  if (!hasPlace || placing || lines.length === 0) return { do: 'none' }
  // 名前を入れていない端末は、名前を入れる画面へ
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', notice: { lines, word: word.trim(), sketch }, name: name.trim() }
}

/** 置けた時。送った線だけを、置く前の線から除く（送っている間に描いた線と、なぞっている途中の線は、残す） */
export function afterPlaced(state: Drawing, sent: Line[]): Drawing {
  const lines = state.lines.filter((line) => !sent.includes(line))
  return lines.length === state.lines.length ? state : { ...state, lines }
}

/** 置いた気づきを、今の一覧に足す。同じ番号の物は、2つにしない */
export function addNotice(notices: Notice[], notice: Notice): Notice[] {
  if (notices.some((one) => one.number === notice.number)) return notices
  return [...notices, notice].sort((a, b) => a.number - b.number)
}

/** 「!」の印を付ける所。線の上の、いちばん上の点（同じ高さなら、いちばん右）。線の上の点なので、線のそばに出る */
export function markPoint(lines: Line[]): Point {
  let found: Point | null = null
  for (const line of lines) {
    for (const point of line.points) {
      if (!found || point[1] < found[1] || (point[1] === found[1] && point[0] > found[0])) found = point
    }
  }
  return found ?? [0, 0]
}
