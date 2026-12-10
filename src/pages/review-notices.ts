import type { Notice } from '../api/places.ts'
import type { Drawing, Line } from './review-lines.ts'

// 置いた物を、今の一覧に足す時の計算（レビューの場と、気づきの詳細で使う）。
// 判断は、画面の部品（ReviewPage.tsx）の外に置く。計算だけなので、テストで確かめられる。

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
