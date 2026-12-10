import { useEffect, useRef, useState } from 'react'
import { HTML_SIZES, type HtmlWidth } from '../../shared/files.ts'
import styles from './review-page.module.css'

// HTML の版の画面（決まり「HTML の置き方」）。
// HTML は、選んだ幅（スマホの幅か PC の幅）の大きさのまま描き、置き場所の幅に収まるように縮めて出す。
// だから、どの端末で開いても、文字の折り返しの位置が同じになる。
// HTML は、ほかの人が作った物なので、閉じた枠（sandbox）の中で動かす。このサイトの名前や、端末が覚えた物は、HTML から読めない。
// 枠の中のボタンを押せるようにするのは、決まり「描くと触る」の Issue。いまは、なぞると線が出る（枠は指やマウスを受け取らない）。

type Props = {
  src: string
  width: HtmlWidth
  title: string
  onLoad: () => void
}

export default function VersionHtml({ src, width, title, onLoad }: Props) {
  const size = HTML_SIZES[width]
  const box = useRef<HTMLDivElement>(null)
  // 縮める割合。置き場所の幅 ÷ HTML の幅
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => setScale(element.clientWidth / size.width || 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [size.width])

  return (
    <div ref={box} className={styles.htmlBox} style={{ aspectRatio: `${size.width} / ${size.height}` }}>
      <iframe
        className={styles.html}
        src={src}
        title={title}
        sandbox="allow-scripts"
        width={size.width}
        height={size.height}
        style={{ transform: `scale(${scale})` }}
        tabIndex={-1}
        data-part="version-html"
        onLoad={onLoad}
      />
    </div>
  )
}
