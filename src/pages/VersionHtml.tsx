import { useEffect, useRef, useState } from 'react'
import { HTML_SIZES, HTML_TYPE, type HtmlWidth, htmlContentType } from '../../shared/files.ts'
import styles from './review-page.module.css'

// HTML の版の画面（決まり「HTML の置き方」）。
// HTML は、選んだ幅（スマホの幅か PC の幅）の大きさのまま描き、置き場所の幅に収まるように縮めて出す。
// だから、どの端末で開いても、文字の折り返しの位置が同じになる。
// HTML は、ほかの人が作った物なので、閉じた枠（sandbox）の中で動かす。このサイトの名前や、端末が覚えた物は、HTML から読めない。
// また、場の URL（場の番号）が HTML の中の物に知られないように、HTML は、端末の中だけの URL（blob:）にしてから出し、
// どこから開いたか（referrer）も渡さない。
// 枠の中のボタンを押せるようにするのは、決まり「描くと触る」の Issue。いまは、なぞると線が出る（枠は指やマウスを受け取らない）。

type Props = {
  src: string
  width: HtmlWidth
  title: string
  /** HTML が読めて、出た時。読めなかった時は呼ばない（線を描けないままにする） */
  onLoad: () => void
}

/** 版のファイルを読み、端末の中だけの URL にする。読めなかった時と、HTML でなかった時は null */
async function toLocalUrl(src: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(src, { signal })
  if (!response.ok || !(response.headers.get('Content-Type') ?? '').startsWith(HTML_TYPE)) return null
  const bytes = new Uint8Array(await response.arrayBuffer())
  return URL.createObjectURL(new Blob([bytes], { type: htmlContentType(bytes) }))
}

export default function VersionHtml({ src, width, title, onLoad }: Props) {
  const size = HTML_SIZES[width]
  const box = useRef<HTMLDivElement>(null)
  // 縮める割合。置き場所の幅 ÷ HTML の幅
  const [scale, setScale] = useState(1)
  const [localUrl, setLocalUrl] = useState<string | null>(null)

  useEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => setScale(element.clientWidth / size.width || 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [size.width])

  useEffect(() => {
    const controller = new AbortController()
    let made: string | null = null
    toLocalUrl(src, controller.signal)
      .then((url) => {
        made = url
        if (controller.signal.aborted && url) URL.revokeObjectURL(url)
        else setLocalUrl(url)
      })
      .catch(() => setLocalUrl(null))
    return () => {
      controller.abort()
      if (made) URL.revokeObjectURL(made)
      setLocalUrl(null)
    }
  }, [src])

  return (
    <div ref={box} className={styles.htmlBox} style={{ aspectRatio: `${size.width} / ${size.height}` }}>
      <iframe
        className={styles.html}
        src={localUrl ?? undefined}
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        width={size.width}
        height={size.height}
        style={{ transform: `scale(${scale})` }}
        tabIndex={-1}
        data-part="version-html"
        // 何も入っていない枠も「出た」と知らせるので、HTML を入れた後だけ、出たことにする
        onLoad={() => {
          if (localUrl) onLoad()
        }}
      />
    </div>
  )
}
