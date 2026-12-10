// まとめた HTML が、最初の画面を出せるかを、場を作る前に確かめる（決まり「Kotlin の取り込み」）。
// 端末の中の、見えない閉じた枠（部品の地図を測る時と同じ形）で1回動かし、中からの知らせ（runtime/player.js）を読む。

import { HTML_SIZES } from '../../shared/files.ts'

/** 知らせの、印の語（runtime/player.js と同じ） */
export const KOTLIN_MESSAGE = 'pre-11:kotlin'

/** 知らせを待つ長さ */
const WAIT_MS = 10000

export type StartResult = { ok: true } | { ok: false; reason: 'no_entry' | 'error'; detail: string }

/** 枠から届いた知らせを読む。決めた形でない物は null。枠の中は、ほかの人が書いたコードなので、文は長さを切る */
export function readStartReport(data: unknown): StartResult | null {
  if (typeof data !== 'object' || data === null) return null
  const { kind, ok, reason, detail } = data as { kind?: unknown; ok?: unknown; reason?: unknown; detail?: unknown }
  if (kind !== KOTLIN_MESSAGE || typeof ok !== 'boolean') return null
  if (ok) return { ok: true }
  return { ok: false, reason: reason === 'no_entry' ? 'no_entry' : 'error', detail: String(detail ?? '').slice(0, 300) }
}

export async function checkStart(html: Blob, signal?: AbortSignal): Promise<StartResult> {
  const url = URL.createObjectURL(html)
  const size = HTML_SIZES.phone
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('referrerpolicy', 'no-referrer')
  frame.tabIndex = -1
  Object.assign(frame.style, { position: 'fixed', left: '0', top: '0', opacity: '0', zIndex: '-1', width: `${size.width}px`, height: `${size.height}px`, border: '0', pointerEvents: 'none' })
  let stop = () => {}
  try {
    return await new Promise<StartResult>((resolve, reject) => {
      const timer = setTimeout(() => resolve({ ok: false, reason: 'error', detail: '時間がかかりすぎて、画面が出ませんでした' }), WAIT_MS)
      const listen = (event: MessageEvent) => {
        if (event.source !== frame.contentWindow) return
        const result = readStartReport(event.data)
        if (result) resolve(result)
      }
      const abort = () => reject(new DOMException('やめました', 'AbortError'))
      stop = () => {
        clearTimeout(timer)
        removeEventListener('message', listen)
        signal?.removeEventListener('abort', abort)
      }
      if (signal?.aborted) return abort()
      signal?.addEventListener('abort', abort)
      addEventListener('message', listen)
      frame.src = url
      document.body.append(frame)
    })
  } finally {
    stop()
    frame.remove()
    URL.revokeObjectURL(url)
  }
}
