import type { ReactNode } from 'react'
import { HTML_SIZES, type HtmlWidth } from '../../shared/files.ts'
import styles from './solve.module.css'
import VersionHtml from './VersionHtml.tsx'

// 解決の時に並べる画面1つ（前の画面か、修正後の画面）。
// 上に重ねる物（children）は、画面の中身の左上からの割合で置く。画面を送ると、一緒に動く（レビューの場の電球と同じ）。

type Props = {
  side: 'before' | 'after'
  caption: string
  /** 画面のファイルの URL。まだ用意できていない時は空 */
  src: string
  kind: 'image' | 'html'
  htmlWidth?: HtmlWidth
  /** true の時は、HTML の中身を送れる */
  touchable?: boolean
  children?: ReactNode
  /** 見えている所に重ねる物（なぞる線）。中身を送っても、動かない */
  overlay?: ReactNode
}

const noop = () => {}

export default function SolveScreen({ side, caption, src, kind, htmlWidth, touchable = false, children, overlay }: Props) {
  const width = kind === 'html' ? (htmlWidth ?? 'phone') : undefined
  const layer = (
    <div className={styles.layer} data-part={`solve-layer-${side}`}>
      {children}
    </div>
  )
  return (
    <figure className={styles.figure} data-part={`solve-${side}`} data-width={width}>
      <figcaption>{caption}</figcaption>
      <div className={styles.screen} data-kind={kind} style={width ? { maxWidth: HTML_SIZES[width].width } : undefined}>
        {src && width && (
          <VersionHtml key={src} src={src} width={width} title={`${caption}の画面`} touchable={touchable} resetKey={0} onLoad={noop}>
            {layer}
          </VersionHtml>
        )}
        {src && !width && (
          <div className={styles.canvas}>
            <img className={styles.image} src={src} alt={`${caption}の画面`} draggable={false} />
            {layer}
          </div>
        )}
        {overlay}
      </div>
    </figure>
  )
}
