import { HTML_SIZES, type HtmlWidth, htmlContentType } from '../../shared/files.ts'
import type { Layout } from '../../shared/layout.ts'
import { frameName, htmlParts, readLayoutReport } from '../pages/html-frame.ts'

// HTML のファイルの、部品の地図を測る（決まり「気づきが付いてくる」）。
// 送る前に、端末の中で、見えない枠に HTML を開き、開き終えた時の知らせ（html-frame.ts の足したスクリプト）から地図を読む。
// 枠は、レビューの場で出す時と同じ（閉じた枠、選んだ幅の画面1つ分の大きさ）なので、同じ地図になる。
// 測れなかった時（知らせが来ない、HTML の中でスクリプトが止まっている など）は null。その版は、地図の無い版になる。

/** 知らせを待つ長さ */
const WAIT_MS = 5000

/** screen は、移った先の画面のタブの版の、アプリを開く path（決まり「移った先の画面」。無い時は、最初の画面） */
export async function measureHtml(file: Blob, width: HtmlWidth, screen: string | null = null): Promise<Layout | null> {
  if (typeof document === 'undefined') return null
  const bytes = new Uint8Array(await file.arrayBuffer())
  const url = URL.createObjectURL(new Blob(htmlParts(bytes, true), { type: htmlContentType(bytes) }))
  const size = HTML_SIZES[width]
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('referrerpolicy', 'no-referrer')
  frame.tabIndex = -1
  const name = frameName(screen, '')
  if (name) frame.name = name
  // 出す時と同じ大きさで、透明にして、画面の中に置く（画面の外に置くと、ブラウザが枠の大きさを決めるのを後回しにして、測れない時があるため）
  Object.assign(frame.style, { position: 'fixed', left: '0', top: '0', opacity: '0', zIndex: '-1', width: `${size.width}px`, height: `${size.height}px`, border: '0', pointerEvents: 'none' })
  try {
    return await new Promise<Layout | null>((resolve) => {
      const timer = setTimeout(() => finish(null), WAIT_MS)
      function finish(layout: Layout | null) {
        clearTimeout(timer)
        removeEventListener('message', listen)
        resolve(layout)
      }
      function listen(event: MessageEvent) {
        // この枠から来た、開き終えた時の知らせだけを読む
        if (event.source !== frame.contentWindow) return
        const layout = readLayoutReport(event.data, size.width, size.height)
        if (layout) finish(layout)
      }
      addEventListener('message', listen)
      frame.src = url
      document.body.append(frame)
    })
  } finally {
    frame.remove()
    URL.revokeObjectURL(url)
  }
}
