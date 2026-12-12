import { MEMO_FULL_MESSAGE } from '../api/places.ts'
import { talkMessages } from './card-talk.ts'
import type { Drawing, Line, Pen } from './review-lines.ts'

// 決まり「ミニメモ」: カードの「かく」で出る、みんなで描き足せる絵。ペンの色は5つ、消しゴムは、紙の色の太い線。「もどす」は、のせる前の線を1本ずつ。
// 判断は、画面の部品（MiniMemo.tsx）の外に置く。計算だけなので、テストで確かめられる。

/** 紙の色（ミニメモの地と、消しゴムの線の色。決まり「見た目」） */
export const PAPER = '#efe9dc'

/** ペンの色（5つ）。名前は、色を選ぶ所の読み上げに使う */
export const memoColors = [
  { name: '黒', color: '#212121' },
  { name: '白', color: '#ffffff' },
  { name: '青', color: '#1e88e5' },
  { name: '赤', color: '#e53935' },
  { name: '黄', color: '#fdd835' },
] as const

/** ペンの太さと、消しゴムの太さ（ミニメモの幅を MEMO_WIDTH とした時の px。どの大きさで出しても、同じ割合の太さになる） */
export const MEMO_PEN_WIDTH = 3
export const MEMO_ERASER_WIDTH = 24
/** 太さの元になる、ミニメモの幅 */
export const MEMO_WIDTH = 400

/** ミニメモの道具。ペン（色つき）か、消しゴム */
export type MemoTool = { kind: 'pen'; color: string } | { kind: 'eraser' }

export const firstMemoTool: MemoTool = { kind: 'pen', color: memoColors[0].color }

/** 道具で描く線の色と太さ。消しゴムは、紙の色の太い線（前の線の上を塗る） */
export function penOf(tool: MemoTool): Pen {
  return tool.kind === 'eraser' ? { color: PAPER, width: MEMO_ERASER_WIDTH } : { color: tool.color, width: MEMO_PEN_WIDTH }
}

/** 色を選んだ時。5つの中に無い色は、受け付けない（今の道具のまま）。消しゴムの時に色を選ぶと、ペンに戻る */
export function withMemoColor(tool: MemoTool, color: string): MemoTool {
  return memoColors.some((choice) => choice.color === color) ? { kind: 'pen', color } : tool
}

/** 線の太さを、絵の四角（横 100・縦 75）の中の太さに直す */
export function viewWidth(width: number): number {
  return (width * 100) / MEMO_WIDTH
}

/** 線の点（ミニメモの左上からの、幅と高さの割合）を、絵の四角（横 100・縦 75）の中の位置にする */
export function viewPoints(line: Line): string {
  return line.points.map(([x, y]) => `${x},${Math.round(y * 0.75 * 100) / 100}`).join(' ')
}

/**
 * 出すミニメモの絵。read は場を読んだ物、posted はこの画面で「のせる」を押して返ってきた物。
 * 線は足すだけで減らないので、本数の多い方が新しい（15秒ごとの読み直しで、ほかの人の線が入った物も、そのまま使える）
 */
export function newerSketch(read: Line[] | undefined, posted: Line[] | undefined): Line[] {
  const before = read ?? []
  return posted && posted.length > before.length ? posted : before
}

/** 読んだ気づきに、この画面で「のせる」を押して返ってきた絵を重ねる */
export function withPostedSketches<T extends { number: number; sketch?: Line[] }>(notices: T[], posted: Record<number, Line[]>): T[] {
  return notices.map((notice) => (posted[notice.number] ? { ...notice, sketch: newerSketch(notice.sketch, posted[notice.number]) } : notice))
}

/** のせた後。送った線だけを除く（送っている間に描いた線と、なぞっている途中の線は、残す） */
export function afterPosted(drawing: Drawing, sent: Line[]): Drawing {
  const lines = drawing.lines.filter((line) => !sent.includes(line))
  return lines.length === drawing.lines.length ? drawing : { ...drawing, lines }
}

/**
 * 「もどす」。まだ「のせる」を押していない線のうち、最後に描いた1本を消す。
 * sending（送っている途中の線）は、みんなのミニメモに足されるので、消さない。消す線が無い時は、同じ物を返す
 */
export function undoLine(drawing: Drawing, sending: Line[]): Drawing {
  for (let index = drawing.lines.length - 1; index >= 0; index--) {
    if (!sending.includes(drawing.lines[index])) return { ...drawing, lines: drawing.lines.filter((_, at) => at !== index) }
  }
  return drawing
}

// 開いているミニメモに、描いた順（後ろほど新しい）。⌘／Ctrl＋Z は、最後に描いたミニメモに効く。閉じたミニメモは、除く
let drawnOrder: string[] = []

/** そのミニメモに、線を1本描いた */
export function markDrawn(id: string): void {
  drawnOrder = [...drawnOrder.filter((one) => one !== id), id]
}

/** そのミニメモが閉じた */
export function forgetDrawn(id: string): void {
  drawnOrder = drawnOrder.filter((one) => one !== id)
}

/** 開いているミニメモの中で、最後に描いた物か */
export function isLastDrawn(id: string): boolean {
  return drawnOrder.at(-1) === id
}

/** のせられなかった時の文。reason は、Worker が返した error の語 */
export function postFailedMessage(reason: string): string {
  if (reason === 'memo_full') return MEMO_FULL_MESSAGE
  if (reason === 'solved') return talkMessages.solved
  return '描いた線を、のせられませんでした'
}

/**
 * のせられなかった時の、描いた線。200本を超えた時と、もう解決していた時は、足せないので、描いた線を消す（その「のせる」の線は、どれも足されない）。
 * ほかの時（通信が切れた時など）は、もう一度「のせる」を押せるように、残す
 */
export function afterPostFailed(drawing: Drawing, sent: Line[], reason: string): Drawing {
  return reason === 'memo_full' || reason === 'solved' ? afterPosted(drawing, sent) : drawing
}
