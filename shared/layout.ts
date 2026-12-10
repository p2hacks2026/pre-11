// 部品の地図（決まり「気づきが付いてくる」）。画面（src/）と Worker（worker/）の両方で使う。
// HTML の版1つ分の、部品（ボタン、文字、画像など）の一覧。開き終えた最初の状態で、枠の中で測った物。
// 位置と大きさは、中身の左上からの CSS の px（HTML の出る幅で描いた時）。

/** 部品1つ。tag は種類（要素の名前、小文字）。text は中の文字（空白をまとめた物）。x, y, w, h は四角 */
export type Part = { tag: string; text: string; x: number; y: number; w: number; h: number }

/** 部品の地図。width は HTML の出る幅、height は中身の高さ（どちらも CSS の px） */
export type Layout = { width: number; height: number; parts: Part[] }

/** 部品の数の上限。多い時は、文書の順で、ここまでだけを測る */
export const MAX_PARTS = 3000

/** 部品の中の文字の上限（文字の数）。長い時は、ここまでで切って測る */
export const MAX_PART_TEXT = 200

/** 部品の地図を送る時の大きさの上限（バイト） */
export const MAX_LAYOUT_BYTES = 1_000_000

/** 位置と大きさの上限（CSS の px） */
const MAX_COORD = 1_000_000

/** 中の文字をそろえる（続く空白を1つにし、前後の空白を除く）。測る側と確かめる側で、同じにするため */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

const isCoord = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_COORD
const isSize = (value: unknown): value is number => isCoord(value) && value >= 0

/**
 * 部品の地図を確かめる。枠の中は、ほかの人が作った HTML なので、届いた値は信用しない。
 * 形・数・大きさの上限を確かめ、通る時は、余分な物を除いた形を返す。通らない時は null
 */
export function checkLayout(value: unknown): Layout | null {
  if (typeof value !== 'object' || value === null) return null
  const { width, height, parts } = value as { width?: unknown; height?: unknown; parts?: unknown }
  if (!isSize(width) || !isSize(height) || width === 0 || height === 0) return null
  if (!Array.isArray(parts) || parts.length > MAX_PARTS) return null
  const checked: Part[] = []
  for (const part of parts) {
    if (typeof part !== 'object' || part === null) return null
    const { tag, text, x, y, w, h } = part as { tag?: unknown; text?: unknown; x?: unknown; y?: unknown; w?: unknown; h?: unknown }
    if (typeof tag !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(tag)) return null
    if (typeof text !== 'string') return null
    const normalized = normalizeText(text)
    if ([...normalized].length > MAX_PART_TEXT) return null
    if (!isCoord(x) || !isCoord(y) || !isSize(w) || !isSize(h)) return null
    checked.push({ tag, text: normalized, x, y, w, h })
  }
  return { width, height, parts: checked }
}
