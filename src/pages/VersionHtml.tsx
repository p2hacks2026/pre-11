import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react'
import { HTML_SIZES, HTML_TYPE, type HtmlWidth, htmlContentType } from '../../shared/files.ts'
import { htmlParts, layerShift, readFrameReport, scrollOrder } from './html-frame.ts'
import styles from './review-page.module.css'

// HTML の版の画面（決まり「HTML の置き方」「描くと触る」「線と画面の位置」）。
// HTML は、選んだ幅（スマホの幅か PC の幅）の画面1つ分の大きさのまま描き、置き場所の幅に収まるように縮めて出す。
// だから、どの端末で開いても、文字の折り返しの位置が同じになる。
// 縦に長い HTML は、枠の中で送る。線と印は、中身の高さいっぱいの層（layer）に置き、送った分だけ一緒に動かす。
// 線と印の位置は、この層の中の割合で持つので、どの端末でも、中身の同じ所に重なる。
// HTML は、ほかの人が作った物なので、閉じた枠（sandbox）の中で動かす。このサイトの名前や、端末が覚えた物は、HTML から読めない。
// また、場の URL（場の番号）が HTML の中の物に知られないように、HTML は、端末の中だけの URL（blob:）にしてから出し、
// どこから開いたか（referrer）も渡さない。

type Props = {
  src: string
  width: HtmlWidth
  title: string
  /** 「触る」の時は true。枠の中のボタンやリンクを押せて、中身を送れる。「描く」の時は、枠は指やマウスを受け取らない */
  touchable: boolean
  /** 変わると、HTML を読み直して、最初の状態に戻す（「触る」から「描く」に切り替えた時）。送った位置には戻す */
  resetKey: number
  /** HTML が読めて、描けるようになった時（読み直した時も、そのたびに呼ぶ）。読めなかった時は呼ばない */
  onLoad: () => void
  /** 中身の高さいっぱいの層。線と印の位置は、この層の中の割合で決める（描ける版だけが渡す） */
  layerRef?: Ref<HTMLDivElement>
  /** 層に置く物（線と印） */
  children: ReactNode
  /** true の時は、版が並んだ面で、見える所に近づくまで読まない（前の版。開いた時に、全部の版を読んで重くならないように） */
  lazy?: boolean
  /** 見せたい所（中身の高さの割合 y）。at が変わるたびに、その所が枠の真ん中に来るまで、中身を送る（カードを押した時の電球） */
  reveal?: { y: number; at: number } | null
}

/** 見える所から、どれだけ手前で読み始めるか（左右の px） */
const LAZY_MARGIN = '0px 600px'

/** 知らせを送ってこない HTML（中でスクリプトを止めている物など）を、待つ長さ。過ぎたら、画面1つ分だけを、送れない形で出す */
const REPORT_WAIT_MS = 1500

/** 版のファイルを読み、端末の中だけの URL にする。読めなかった時と、HTML でなかった時は null */
async function toLocalUrl(src: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(src, { signal })
  if (!response.ok || !(response.headers.get('Content-Type') ?? '').startsWith(HTML_TYPE)) return null
  const bytes = new Uint8Array(await response.arrayBuffer())
  return URL.createObjectURL(new Blob(htmlParts(bytes), { type: htmlContentType(bytes) }))
}

export default function VersionHtml({ src, width, title, touchable, resetKey, onLoad, layerRef, children, lazy = false, reveal = null }: Props) {
  const size = HTML_SIZES[width]
  const box = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  // 縮める割合。置き場所の幅 ÷ HTML の幅
  const [scale, setScale] = useState(1)
  const [localUrl, setLocalUrl] = useState<string | null>(null)
  // 中身の高さ（CSS の px）。最初に開いた時の高さに決めて、読み直しても変えない（線の位置がずれないように）。
  // どの版のファイルの高さかも持ち、ほかのファイルに変わったら、測り直す
  const [measured, setMeasured] = useState<{ src: string; height: number; noReport: boolean } | null>(null)
  const height = measured?.src === src ? measured.height : null
  const noReport = measured?.src === src && measured.noReport
  // 中身を送った位置（CSS の px）。読み直しても、この位置に戻す
  const [scroll, setScroll] = useState(0)
  const scrollNow = useRef(0)
  const heightNow = useRef<number | null>(null)
  const readyNow = useRef(false)
  const latestOnLoad = useRef(onLoad)
  useEffect(() => {
    latestOnLoad.current = onLoad
    heightNow.current = height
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

  // 見える所に近づいたか。近づくまでは、ファイルを読まない
  const [near, setNear] = useState(!lazy)
  useEffect(() => {
    const element = box.current
    if (near || !element) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true)
      },
      { root: element.closest('[data-part="board"]'), rootMargin: LAZY_MARGIN },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [near])

  useEffect(() => {
    if (!near) return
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
  }, [src, near])

  // 読み直すたびに、まだ描けない形に戻す
  useEffect(() => {
    readyNow.current = false
  }, [resetKey, localUrl])

  // 枠から届く知らせを受け取る。この枠から届いた物だけを見る
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      const target = frame.current?.contentWindow
      if (!target || event.source !== target) return
      const report = readFrameReport(event.data, size.height)
      if (!report) return
      if (report.height === undefined) {
        scrollNow.current = report.scroll
        setScroll(report.scroll)
        return
      }
      // 開き終えた。初めての時は、高さを決める。読み直した時は、送った位置に戻す
      if (heightNow.current === null) {
        heightNow.current = report.height
        setMeasured({ src, height: report.height, noReport: false })
        scrollNow.current = report.scroll
        setScroll(report.scroll)
      } else if (scrollNow.current > 0) {
        target.postMessage(scrollOrder(scrollNow.current), '*')
      }
      readyNow.current = true
      latestOnLoad.current()
    }
    window.addEventListener('message', receive)
    return () => window.removeEventListener('message', receive)
  }, [size.height, src])

  // 見せたい所まで、中身を送る。送れない形で出している時と、高さを測る前は、何もしない
  const revealAt = reveal?.at
  useEffect(() => {
    const target = frame.current?.contentWindow
    const total = heightNow.current
    if (!reveal || !target || total === null || noReport || total <= size.height) return
    const top = Math.round(Math.max(0, Math.min(total - size.height, (reveal.y / 100) * total - size.height / 2)))
    target.postMessage(scrollOrder(top), '*')
    // reveal は、at が変わった時だけ見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealAt])

  function loaded() {
    // 何も入っていない枠も「出た」と知らせるので、HTML を入れた後だけ見る
    if (!localUrl) return
    // 知らせを送ってこない時は、画面1つ分だけを、送れない形で出す（中身だけが動いて、線とずれないように）
    window.setTimeout(() => {
      if (readyNow.current) return
      readyNow.current = true
      if (heightNow.current === null) {
        heightNow.current = size.height
        setMeasured({ src, height: size.height, noReport: true })
      }
      latestOnLoad.current()
    }, REPORT_WAIT_MS)
  }

  const layerHeight = height ?? size.height
  return (
    <div ref={box} className={styles.htmlBox} style={{ aspectRatio: `${size.width} / ${size.height}` }}>
      <iframe
        key={resetKey}
        ref={frame}
        className={touchable ? `${styles.html} ${styles.touchable}` : styles.html}
        src={localUrl ?? undefined}
        title={title}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        scrolling={noReport ? 'no' : undefined}
        width={size.width}
        height={size.height}
        style={{ transform: `scale(${scale})` }}
        tabIndex={touchable ? 0 : -1}
        data-part="version-html"
        onLoad={loaded}
      />
      <div
        ref={layerRef}
        className={styles.htmlLayer}
        style={{ height: `${(layerHeight / size.height) * 100}%`, transform: `translateY(${layerShift(scroll, scale)}px)` }}
        data-part="html-layer"
      >
        {children}
      </div>
    </div>
  )
}
