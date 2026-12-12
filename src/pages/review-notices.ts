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

/**
 * この画面で置いた気づき（added）のうち、まだ出してよい物（決まり「取り下げる」）。
 * 読み直した場（read）に無い物は、場を読み直し始めた時刻（readAt）より前に置いた物なら、ほかの人が取り下げた物なので、出さない（番号は使い回さないので、そう分かる）。
 * 読み直し始めた後に置いた物は、次の読み直しまで出す。読み直していない時（readAt が null）は、全部出す
 */
export function stillThere(added: Notice[], read: Notice[], placedAt: ReadonlyMap<number, number>, readAt: number | null): Notice[] {
  if (readAt === null) return added
  return added.filter((one) => read.some((other) => other.number === one.number) || (placedAt.get(one.number) ?? Infinity) >= readAt)
}

/** この画面で取り下げた気づき（gone）を除く */
export function withoutGone(notices: Notice[], gone: ReadonlySet<number>): Notice[] {
  return gone.size === 0 ? notices : notices.filter((one) => !gone.has(one.number))
}
