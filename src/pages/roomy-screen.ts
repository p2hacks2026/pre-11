import type { CSSProperties } from 'react'
import { type HtmlWidth, HTML_SIZES } from '../../shared/files.ts'

// 幅が広い時の画面の枠の大きさ（決まり「レビューの場の並び」）を決めるための値。使い方は review-page.module.css の .screenColumn の所。

/** 読めた画像の大きさ。src は、その画像の URL */
export type ImageSize = { src: string; width: number; height: number }

/**
 * 画面の元の幅と、縦横の割合。HTML の版は、選んだ幅の大きさ。画像の版は、今出ている画像の幅だけ
 * （画像は、見える高さでは小さくせず、枠の中で送るので、割合は渡さない）。
 * 今の画像がまだ読めていない時と、大きさが 0 の時は、何も返さない。
 */
export function screenStyleOf(htmlWidth: HtmlWidth | undefined | null, image: ImageSize | null, src: string | undefined): CSSProperties | undefined {
  if (htmlWidth) {
    const { width, height } = HTML_SIZES[htmlWidth]
    return { '--screen-width': `${width}px`, '--screen-ratio': width / height } as CSSProperties
  }
  if (!image || image.src !== src || !(image.width > 0 && image.height > 0)) return undefined
  return { '--screen-width': `${image.width}px` } as CSSProperties
}

/**
 * 画像の版の枠の中で、画像の高さが before から after に変わった時の、新しい送り位置。
 * keep（残したい点。画像の高さに対する割合）が見えていた時は、その点を、枠の中の同じ高さに残す。
 * そうでない時は、真ん中に見ていた所を、真ん中に残す（いちばん上を見ていた時は、いちばん上のまま）。
 */
export function keptScroll(top: number, view: number, before: number, after: number, keep: number | null): number {
  const at = keep === null ? -1 : keep * before - top
  const kept = at >= 0 && at <= view
  if (!kept && top <= 0) return 0
  const offset = kept ? at : view / 2
  return Math.max(0, ((top + offset) / before) * after - offset)
}
