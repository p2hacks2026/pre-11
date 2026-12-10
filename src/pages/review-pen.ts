// 決まり「ペン」。線の色は6つ、太さは3つから選べる。
// 色や太さを変えても、前に描いた線は変わらない（線は、描き始めた時のペンの色と太さを、自分で持つ。review-lines.ts の draw）。

import type { Pen } from './review-lines.ts'

/** ペンの色（6つ）。名前は、色を選ぶ所の読み上げに使う */
export const penColors = [
  { name: '赤', color: '#e53935' },
  { name: 'だいだい', color: '#fb8c00' },
  { name: '黄', color: '#fdd835' },
  { name: '緑', color: '#43a047' },
  { name: '青', color: '#1e88e5' },
  { name: '黒', color: '#212121' },
] as const

/** ペンの太さ（3つ）。太さは、画面の上での px */
export const penWidths = [
  { name: '細い', width: 2 },
  { name: 'ふつう', width: 5 },
  { name: '太い', width: 10 },
] as const

/** 開いた時のペン（いちばん初めの色と太さ） */
export const firstPen: Pen = { color: penColors[0].color, width: penWidths[0].width }

/** 色を変える。6つの中に無い色は、受け付けない（今のペンのまま） */
export function withColor(pen: Pen, color: string): Pen {
  return penColors.some((choice) => choice.color === color) ? { ...pen, color } : pen
}

/** 太さを変える。3つの中に無い太さは、受け付けない（今のペンのまま） */
export function withWidth(pen: Pen, width: number): Pen {
  return penWidths.some((choice) => choice.width === width) ? { ...pen, width } : pen
}
