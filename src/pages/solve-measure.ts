import type { ChangedArea, Comparison } from '../../shared/candidates.ts'

// 決まり「測っている所」で、画面に出す文と、今どれを出すかの判断。比べる計算は shared/candidates.ts。

/** なぞる線が、上から下まで行く長さ（仕様書「まだ決めていないこと」の仮の答え） */
export const SWEEP_MS = 1500

export const measureMessages = {
  measuring: '比べています',
  mismatch: '種類が違うので、比べていません',
  none: '変わった所は、見つかりませんでした',
  noShift: '全体のずれは、ありません',
}

/** 枠に付ける札。画像の違う所には、付けない */
export const areaLabels: Record<ChangedArea['reason'], string> = {
  pixels: '',
  text: '文字が変わった',
  size: '大きさが変わった',
  gone: '無くなった',
}

/**
 * 今の様子。mismatch: 種類が違う（線も枠も出さない）／measuring: なぞっているか、まだ比べている／
 * done: 結果を出す／unknown: 比べられなかった（仕様書に文が無いので、何も出さない）
 */
export type Measure = { state: 'mismatch' } | { state: 'measuring' } | { state: 'done'; comparison: Comparison } | { state: 'unknown' }

/** sweeping は、線がまだ下まで行っていない。result は、比べた結果（まだの時は undefined、失敗した時は null） */
export function measureState(mismatch: boolean, sweeping: boolean, result: Comparison | null | undefined): Measure {
  if (mismatch) return { state: 'mismatch' }
  // 比べるのが先に終わっても、線は最後までなぞる
  if (sweeping || result === undefined) return { state: 'measuring' }
  return result?.compared ? { state: 'done', comparison: result } : { state: 'unknown' }
}

/** 全体のずれの文。ずれは、前の画像の画素で、右と下が正 */
export function shiftText({ dx, dy }: { dx: number; dy: number }): string {
  const x = Math.round(dx)
  const y = Math.round(dy)
  const parts = [x ? `${x > 0 ? '右' : '左'}へ ${Math.abs(x)}px` : '', y ? `${y > 0 ? '下' : '上'}へ ${Math.abs(y)}px` : ''].filter(Boolean)
  return parts.length ? `全体が、${parts.join('、')} ずれています` : measureMessages.noShift
}

/** 変わった所の数の文 */
export function countText(areas: ChangedArea[]): string {
  if (areas.length === 0) return measureMessages.none
  const noticed = areas.filter((area) => area.notices.length > 0).length
  // 0 の時は、仕様書の確かめる項目のとおり「0」
  return `変わった所: ${areas.length}つ。そのうち、気づきがある所: ${noticed ? `${noticed}つ` : '0'}`
}

/** 画面の下に出す文（上から順） */
export function noteLines(measure: Measure): string[] {
  if (measure.state === 'mismatch') return [measureMessages.mismatch]
  if (measure.state === 'measuring') return [measureMessages.measuring]
  if (measure.state === 'unknown') return []
  const { kind, shift, areas } = measure.comparison
  // 全体のずれは、画像の時だけ。測れなかった時（null）は、何も言わない
  return [...(kind === 'image' && shift ? [shiftText(shift)] : []), countText(areas)]
}
