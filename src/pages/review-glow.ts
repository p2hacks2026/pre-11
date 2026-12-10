import type { CardSide } from './review-cards.ts'

// 決まり「光る線」。画面の上の線（の印）と、その気づきのカードをつなぐ線と、付いてきた気づきの、前の版の印から新しい版の印への線。
// 位置は、版が並ぶ面の中の px（面を送っても変わらない座標）。測るのは画面の側（ReviewPage.tsx）で、ここは測った物から線を決めるだけ

export type Point = [number, number]
export type Box = { left: number; top: number; right: number; bottom: number }

/** 版1つ分の、測った物。versions は、面に並んだ順（古い順） */
export type MeasuredVersion = {
  /** 版の画面の枠。印が枠の外（HTML を送って見えなくなった所）にある時は、線の端を枠の縁に寄せる */
  screen: Box
  marks: { notice: number; lit: boolean; at: Point }[]
  cards: { notice: number; lit: boolean; side: CardSide; box: Box }[]
}

export type GlowLine = { key: string; kind: 'card' | 'follow'; lit: boolean; d: string }

/** カードの、線をつなぐ所。左のカードは右の縁、右のカードは左の縁の、上の段（電球の高さ） */
const CARD_HEAD = 26

function clampInto([x, y]: Point, box: Box): Point {
  return [Math.min(Math.max(x, box.left), box.right), Math.min(Math.max(y, box.top), box.bottom)]
}

function cardEnd(card: { side: CardSide; box: Box }): Point {
  const y = Math.min(card.box.top + CARD_HEAD, (card.box.top + card.box.bottom) / 2)
  return [card.side === 'left' ? card.box.right : card.box.left, y]
}

const round = (value: number) => Math.round(value * 10) / 10

/** 2つの点を、横に向かって出て横から入る、なめらかな曲線でつなぐ（SVG の path の d） */
export function curve([x1, y1]: Point, [x2, y2]: Point): string {
  const middle = round((x1 + x2) / 2)
  return `M ${round(x1)} ${round(y1)} C ${middle} ${round(y1)}, ${middle} ${round(y2)}, ${round(x2)} ${round(y2)}`
}

/**
 * 面に出す線の全部。光らない線を先に、光る線を後に並べる（光る線が上に重なる）。
 * - カードと印: 同じ版の中で、同じ気づきの印とカードをつなぐ。光るのは、明かりが点いた気づき
 * - 付いてきた気づき: 明かりが点いた気づきだけ、それが出ている版の、隣り合う2つの印をつなぐ（いつも光る）
 */
export function glowLines(versions: MeasuredVersion[]): GlowLine[] {
  const lines: GlowLine[] = []
  versions.forEach((version, index) => {
    for (const card of version.cards) {
      const mark = version.marks.find((one) => one.notice === card.notice)
      if (!mark) continue
      lines.push({ key: `card-${index}-${card.notice}`, kind: 'card', lit: card.lit, d: curve(cardEnd(card), clampInto(mark.at, version.screen)) })
    }
  })
  // 付いてきた気づき。明かりが点いた気づきの番号ごとに、出ている版の印を、古い順に集める
  const trail = new Map<number, Point[]>()
  for (const version of versions) {
    for (const mark of version.marks) {
      if (!mark.lit) continue
      const points = trail.get(mark.notice) ?? []
      points.push(clampInto(mark.at, version.screen))
      trail.set(mark.notice, points)
    }
  }
  for (const [notice, points] of trail) {
    for (let index = 1; index < points.length; index += 1) {
      lines.push({ key: `follow-${notice}-${index}`, kind: 'follow', lit: true, d: curve(points[index - 1], points[index]) })
    }
  }
  return [...lines.filter((line) => !line.lit), ...lines.filter((line) => line.lit)]
}
