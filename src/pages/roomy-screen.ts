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
