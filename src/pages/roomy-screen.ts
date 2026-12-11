import type { CSSProperties } from 'react'
import { type HtmlWidth, HTML_SIZES } from '../../shared/files.ts'

// 気づきのカードが無い時に、画面の枠を広げる（#174）ための値。使い方は review-page.module.css の data-roomy の所。

/** 読めた画像の大きさ。src は、その画像の URL */
export type ImageSize = { src: string; width: number; height: number }

/**
 * 枠を広げる時に使う、画面の幅と、縦横の割合。HTML の版は選んだ幅の大きさ、画像の版は今出ている画像の大きさ。
 * 今の画像がまだ読めていない時と、大きさが 0 の時は、何も返さない（枠は元の大きさのまま）。
 */
export function roomyStyleOf(htmlWidth: HtmlWidth | undefined | null, image: ImageSize | null, src: string | undefined): CSSProperties | undefined {
  const size = htmlWidth ? HTML_SIZES[htmlWidth] : image?.src === src ? image : null
  if (!size || !(size.width > 0 && size.height > 0)) return undefined
  return { '--screen-width': `${size.width}px`, '--screen-ratio': size.width / size.height } as CSSProperties
}
