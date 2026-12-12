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
  /** 移った先の画面のタブの版の、アプリを開く path（決まり「移った先の画面」） */
  screen?: string | null
  /** true の時は、HTML の中身を送れる */
  touchable?: boolean
  children?: ReactNode
  /** 見えている所に重ねる物（なぞる線）。中身を送っても、動かない */
  overlay?: ReactNode
  /** 画面の中身が出た時（画像を読めなかった時も） */
  onShown?: () => void
}

const noop = () => {}

export default function SolveScreen({ side, caption, src, kind, htmlWidth, screen: start = null, touchable = false, children, overlay, onShown = noop }: Props) {
  const width = kind === 'html' ? (htmlWidth ?? 'phone') : undefined
  const layer = (
    <div className={styles.layer} data-part={`solve-layer-${side}`}>
      {children}
    </div>
  )
  const screen = (
    <div className={styles.screen} data-kind={kind} style={width ? { maxWidth: HTML_SIZES[width].width } : undefined}>
      {src && width && (
        <VersionHtml key={src} src={src} width={width} title={`${caption}の画面`} touchable={touchable} resetKey={0} onLoad={onShown} screen={start}>
          {layer}
        </VersionHtml>
      )}
      {src && !width && (
        <div className={styles.canvas}>
          <img className={styles.image} src={src} alt={`${caption}の画面`} draggable={false} onLoad={onShown} onError={onShown} />
          {layer}
        </div>
      )}
      {width && overlay}
    </div>
  )
  return (
    <figure className={styles.figure} data-part={`solve-${side}`} data-width={width}>
      <figcaption>{caption}</figcaption>
      {/* 画像の画面は、中身を送れるので、線は、送れる所の外に重ねる */}
      {!width && overlay !== undefined ? (
        <div className={styles.view}>
          {screen}
          {overlay}
        </div>
      ) : (
        screen
      )}
    </figure>
  )
}
