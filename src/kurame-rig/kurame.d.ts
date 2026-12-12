// kurame.js（利用者が用意した、動く立ち絵の試作。素の JavaScript）の型。読み込むと、window.Kurame が置かれる。
export interface KurameOptions {
  full?: boolean
  force2d?: boolean
  /** 全身の絵の、四方の余白（canvas に対する割合）。0 なら、試作のままの並び */
  pad?: number
  /** pointerdown・up・cancel を受ける要素（既定は canvas） */
  input?: HTMLElement
  /** pointermove を受ける要素（顔を向ける向き。既定は input） */
  track?: HTMLElement | Window
  /** 顔が、いちばん大きく向くまでの距離（canvas の幅に対する倍数。既定は 1） */
  reach?: number
  onAction?: (action: string) => void
  onFrame?: (frame: unknown) => void
}

export interface KurameHandle {
  act(action: 'pet' | 'think' | 'idea' | ''): void
  setFull(value: boolean): void
  setStill(value: boolean): void
  destroy(): void
  readonly mode: 'webgl' | '2d'
}

export interface KurameApi {
  mount(canvas: HTMLCanvasElement, image: HTMLImageElement, options?: KurameOptions): KurameHandle
}

declare global {
  interface Window {
    Kurame?: KurameApi
  }
}
