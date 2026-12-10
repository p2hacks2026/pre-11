import { useEffect, useRef, useState } from 'react'
import { HTML_SIZES, HTML_TYPE, type HtmlWidth, htmlContentType } from '../../shared/files.ts'
import { contentHeightOf, withHeightReport } from './html-height.ts'
import styles from './review-page.module.css'

// HTML の版の画面（決まり「HTML の置き方」「描くと触る」）。
// HTML は、選んだ幅（スマホの幅か PC の幅）の大きさのまま描き、置き場所の幅に収まるように縮めて出す。
// だから、どの端末で開いても、文字の折り返しの位置が同じになる。
// 縦に長い HTML は、中身の高さいっぱいの枠にする。枠の中では送らず、版が並んだ面ごと送る（線と印が、中身と一緒に動く）。
// HTML は、ほかの人が作った物なので、閉じた枠（sandbox）の中で動かす。このサイトの名前や、端末が覚えた物は、HTML から読めない。
// また、場の URL（場の番号）が HTML の中の物に知られないように、HTML は、端末の中だけの URL（blob:）にしてから出し、
// どこから開いたか（referrer）も渡さない。

type Props = {
  src: string
  width: HtmlWidth
  title: string
  /** 「触る」の時は true。枠の中のボタンやリンクを押せる。「描く」の時は、枠は指やマウスを受け取らない */
  touchable: boolean
  /** 変わると、HTML を読み直して、最初の状態に戻す（「触る」から「描く」に切り替えた時） */
  resetKey: number
  /** HTML が読めて、高さが決まった時。読めなかった時は呼ばない（線を描けないままにする） */
  onLoad: () => void
}

/** 高さを知らせてこない HTML（中でスクリプトを止めている物など）を、待つ長さ。過ぎたら、画面1つ分の高さで出す */
const HEIGHT_WAIT_MS = 1500

/** 版のファイルを読み、端末の中だけの URL にする。読めなかった時と、HTML でなかった時は null */
async function toLocalUrl(src: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(src, { signal })
  if (!response.ok || !(response.headers.get('Content-Type') ?? '').startsWith(HTML_TYPE)) return null
  const bytes = new Uint8Array(await response.arrayBuffer())
  return URL.createObjectURL(new Blob([withHeightReport(bytes)], { type: htmlContentType(bytes) }))
}

export default function VersionHtml({ src, width, title, touchable, resetKey, onLoad }: Props) {
  const size = HTML_SIZES[width]
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  // 縮める割合。置き場所の幅 ÷ HTML の幅
  const [scale, setScale] = useState(1)
  const [localUrl, setLocalUrl] = useState<string | null>(null)
  // 中身の高さ（CSS の px）。最初に開いた時の高さに決めて、読み直しても変えない（線の位置がずれないように）。
  // どの版のファイルの高さかも持ち、ほかのファイルに変わったら、測り直す
  const [measured, setMeasured] = useState<{ src: string; height: number } | null>(null)
  const height = measured?.src === src ? measured.height : null
  const setHeight = (value: number) => setMeasured((current) => (current?.src === src ? current : { src, height: value }))
  const latestOnLoad = useRef(onLoad)
  useEffect(() => {
    latestOnLoad.current = onLoad
  })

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

  // HTML の中から届く、中身の高さの知らせを受け取る。この枠から届いた物だけを見る
  useEffect(() => {
    if (height !== null) return
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return
      const reported = contentHeightOf(event.data, size.height)
      if (reported !== null) setHeight(reported)
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
    // setHeight は src だけで決まるので、src を見れば足りる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height, size.height, src])

  // 高さが決まったら、描けるようにする
  useEffect(() => {
    if (height !== null) latestOnLoad.current()
  }, [height])

  function loaded() {
    // 何も入っていない枠も「出た」と知らせるので、HTML を入れた後だけ見る
    if (!localUrl || height !== null) return
    // 高さを知らせてこない時は、画面1つ分の高さで出す
    window.setTimeout(() => setHeight(size.height), HEIGHT_WAIT_MS)
  }

  const shownHeight = height ?? size.height
  return (
    <div ref={box} className={styles.htmlBox} style={{ aspectRatio: `${size.width} / ${shownHeight}` }}>
      <iframe
        key={resetKey}
        ref={frame}
        className={touchable ? `${styles.html} ${styles.touchable}` : styles.html}
        src={localUrl ?? undefined}
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        width={size.width}
        height={shownHeight}
        style={{ transform: `scale(${scale})` }}
        tabIndex={touchable ? 0 : -1}
        data-part="version-html"
        onLoad={loaded}
      />
    </div>
  )
}
