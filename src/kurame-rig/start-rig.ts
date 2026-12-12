import type { KurameApi, KurameHandle } from './kurame.d.ts'

// 動く立ち絵（kurame.js）を、止まった絵の箱の上に重ねて動かす・片づける仕組み（画面の部品 KurameRig.tsx が使う）。
// 動かせない時（動きを減らす設定、canvas が使えない、読み込みに失敗、mount が例外）は、何もしない。
// そのまま、止まった絵（img）が出ている。

/** 箱より広げる割合（片側。CSS の inset: -12% と合わせる）。canvas に対する余白は、12 / 124 */
export const RIG_PAD = 0.12 / 1.24

type MediaLike = {
  matches: boolean
  addEventListener(type: 'change', listener: () => void): void
  removeEventListener(type: 'change', listener: () => void): void
}

export type RigDeps = {
  matchMedia: ((query: string) => MediaLike) | undefined
  /** canvas を作る（使えない端末では null） */
  createCanvas: () => HTMLCanvasElement | null
  /** kurame.js と絵を読む（ブラウザの中でだけ呼ばれる） */
  load: () => Promise<{ api: KurameApi; image: HTMLImageElement }>
  /** 顔を向ける向き（カーソルや指の位置）を聞く所 */
  track: Window
  canvasClassName: string
}

/** 動く立ち絵を動かし始める。戻り値は、片づける関数（canvas を外し、destroy を呼ぶ）。onReady は、描けた時に true、止めた時に false */
export function startRig(box: HTMLElement, deps: RigDeps, onReady: (on: boolean) => void): () => void {
  const media = deps.matchMedia?.('(prefers-reduced-motion: reduce)')
  // 動きを減らす設定かどうか分からない端末では、動かさない
  if (!media) return () => {}

  let generation = 0
  let live: { canvas: HTMLCanvasElement; handle: KurameHandle } | undefined

  const stop = () => {
    generation += 1
    if (live) {
      try {
        live.handle.destroy()
      } catch {
        // 片づけの失敗は、止まった絵に戻るのを邪魔しない
      }
      live.canvas.remove()
      box.style.cursor = ''
      live = undefined
    }
    onReady(false)
  }

  const start = () => {
    generation += 1
    const mine = generation
    deps.load().then(
      ({ api, image }) => {
        // 読み込み中に、片づけられた（画面が消えた・動きを減らす設定になった・2 回目の mount になった）
        if (mine !== generation) return
        const canvas = deps.createCanvas()
        if (!canvas) return
        canvas.className = deps.canvasClassName
        canvas.setAttribute('aria-hidden', 'true')
        box.appendChild(canvas)
        let drawn = false
        let notified = false
        // GPU の絵が失われた間（kurame.js は描かなくなる）は、止まった絵を出し、戻ったら、次のフレームで動く立ち絵に戻す
        canvas.addEventListener('webglcontextlost', () => {
          if (notified) onReady(false)
          notified = false
        })
        let handle: KurameHandle | undefined
        try {
          handle = api.mount(canvas, image, {
            full: true,
            pad: RIG_PAD,
            input: box,
            track: deps.track,
            reach: 3,
            // 描けた事は、1 回目だけ知らせる（毎フレームの状態更新には使わない）
            onFrame: () => {
              drawn = true
              if (handle && !notified) {
                notified = true
                onReady(true)
              }
            },
          })
        } catch {
          canvas.remove()
          return
        }
        live = { canvas, handle }
        if (drawn && !notified) {
          notified = true
          onReady(true)
        }
      },
      () => {
        // 読み込みに失敗した時は、止まった絵のまま
      },
    )
  }

  if (!media.matches) start()
  const change = () => {
    stop()
    if (!media.matches) start()
  }
  // 古い Safari には、MediaQueryList.addEventListener が無い（その時は、設定が替わっても、そのまま）
  const listens = typeof media.addEventListener === 'function'
  if (listens) media.addEventListener('change', change)
  return () => {
    if (listens) media.removeEventListener('change', change)
    stop()
  }
}
