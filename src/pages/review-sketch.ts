import type { NoticeInput } from '../../shared/notices.ts'
import { type CardSide, cardSide } from './review-cards.ts'
import { type Drawing, type Line, noDrawing } from './review-lines.ts'

// 決まり「ミニスペース」。置く前の、画面の上の線と、ミニスペースの絵（どちらも、この端末の中だけにある）。
// 判断は、画面の部品（ReviewPage.tsx）の外に置く。計算だけなので、テストで確かめられる。

/**
 * 置く前の物。screen は画面の上の線、sketch はミニスペースの絵（点は、ミニスペースの左上からの割合）。
 * order は、描き終えた線の、描いた順（画面とミニスペースを合わせて。「1つ戻す」で、最後の1本を消すため）
 */
export type Pending = { screen: Drawing; sketch: Drawing; order: Line[] }

/** 何も描いていない状態 */
export const noPending: Pending = { screen: noDrawing, sketch: noDrawing, order: [] }

/** 線をなぞった後。描き終えた線が増えた時は、描いた順に足す */
export function afterDraw(pending: Pending, where: 'screen' | 'sketch', next: Drawing): Pending {
  const before = pending[where]
  if (next === before) return pending
  const finished = next.lines.length > before.lines.length ? next.lines[next.lines.length - 1] : null
  return { ...pending, [where]: next, order: finished ? [...pending.order, finished] : pending.order }
}

/** 画面の上の線が全部消えた時は、ミニスペースも、中の絵も消える */
function dropSketchIfEmpty(pending: Pending): Pending {
  if (pending.screen.lines.length > 0) return pending
  return { ...pending, sketch: noDrawing, order: [] }
}

/** 「1つ戻す」。画面の上の線とミニスペースの絵のうち、最後に描いた1本を消す。なぞっている途中の線は、そのまま */
export function undoPending(pending: Pending): Pending {
  const last = pending.order[pending.order.length - 1]
  if (!last) return pending
  const order = pending.order.slice(0, -1)
  const without = (drawing: Drawing): Drawing => (drawing.lines.includes(last) ? { ...drawing, lines: drawing.lines.filter((line) => line !== last) } : drawing)
  return dropSketchIfEmpty({ screen: without(pending.screen), sketch: without(pending.sketch), order })
}

/**
 * 置けた時。送った線と絵だけを除く（送っている間に描いた物と、なぞっている途中の線は、残す）。
 * ただし、画面の上の線が1本も残らない時は、決まり「ミニスペース」のとおり、ミニスペースも、送っている間に描いた絵も消える
 */
export function afterPlacedPending(pending: Pending, sent: NoticeInput): Pending {
  const sentLines = new Set<Line>([...sent.lines, ...sent.sketch])
  const keep = (drawing: Drawing): Drawing => {
    const lines = drawing.lines.filter((line) => !sentLines.has(line))
    return lines.length === drawing.lines.length ? drawing : { ...drawing, lines }
  }
  return dropSketchIfEmpty({ screen: keep(pending.screen), sketch: keep(pending.sketch), order: pending.order.filter((line) => !sentLines.has(line)) })
}

/**
 * ミニスペースが出る側。描き終えた画面の上の線が無い時は、出ない（null。1本目をなぞっている間も、まだ出ない）。
 * 最初に描いた線（置く前の線の1本目）を囲む四角の真ん中で決める。後から描いた線では変わらない（置くまで、同じ側）
 */
export function sketchSide(screen: Drawing): CardSide | null {
  const first = screen.lines[0]
  if (!first) return null
  return cardSide([first])
}

/** 横の位置と幅（画面の上の px）。left と right だけを見る */
type Span = { left: number; right: number }

/**
 * ミニスペースを見せるために、版が並ぶ面を、横にどれだけ送るか（px。右へ送る時は正、左へは負）。
 * 見えている範囲（view）の中に、もう全部ある時は 0（送らない）。外にはみ出している時は、余白（margin）を付けて、はみ出した分だけ送る。
 * 見えている範囲より広い時は、左の端を合わせる（絵を描く所の、描き始めの側を見せる）
 */
export function scrollToShow(view: Span, target: Span, margin = 8): number {
  if (target.left >= view.left && target.right <= view.right) return 0
  if (target.right - target.left + margin * 2 > view.right - view.left || target.left < view.left) return target.left - view.left - margin
  return target.right - view.right + margin
}
