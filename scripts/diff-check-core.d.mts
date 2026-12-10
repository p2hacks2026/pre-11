// diff-check-core.mjs を TypeScript（shared/candidates.ts）から使うための型。使う所だけを書く（#133）

export type Box = { x: number; y: number; width: number; height: number }

export type Shift = { dx: number; dy: number }

export type Change = Box & { pixels: number }

export type PixelMap = {
  /** 後の絵の画素ごとの、採ったずれ（shifts の番号）。-1 は見ていない画素 */
  shiftOf: Int32Array
  shifts: Shift[]
  /** 後の絵の画素ごとの、残したかたまり（changes の番号）。-1 は、変わった画素でないか、捨てたかたまりの画素 */
  blobOf: Int32Array
}

export type MeasureOptions = {
  region?: Box
  color?: { before: ArrayLike<number>; after: ArrayLike<number> }
  settings?: Record<string, number | boolean>
  pixelMap?: boolean
}

export type MeasureResult = {
  width: number
  height: number
  judgedFraction: number
  changes: Change[]
  unseen: Change[]
  /** 点検を通った窓のずれと、窓の数（多い順） */
  shifts: (Shift & { windows: number })[]
  pixelMap?: PixelMap
}

export const DEFAULTS: Readonly<Record<string, number | boolean>>

export function measureChanges(
  before: ArrayLike<number>,
  after: ArrayLike<number>,
  width: number,
  height: number,
  options?: MeasureOptions,
): MeasureResult
