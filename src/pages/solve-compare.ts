import { type CandidateNotice, type CandidateVersion, type Comparison, compareVersions } from '../../shared/candidates.ts'
import type { HtmlWidth } from '../../shared/files.ts'
import type { Layout } from '../../shared/layout.ts'
import { type Version, screenOfAfter, screenOfVersion } from '../api/places.ts'
import type { BulbOnScreen } from './review-bulbs.ts'
import type { AfterScreen } from './use-solve-compare.ts'

// 「解決する気づきを選ぶ」で、前の画面と修正後の画面を比べる（決まり「解決の候補」）。比べる計算は shared/candidates.ts。
// ここは、比べる物（画像の画素、HTML の部品の地図）を集める順番だけ。集め方（ブラウザの中の物）は、外から渡す（テストで差し替えるため）。
//   - 種類が違う時（画像と HTML）: 何も読まずに、比べなかった結果（kind_mismatch）を返す
//   - HTML（Kotlin から作った版も HTML）: 両方の部品の地図を、レビューの場で出す時と同じ枠で測ってから比べる。
//     前の版の地図は、版を作った時に Worker に送ってあるが、場を読む受け口では返さないので、端末でもう一度測る（同じ枠なので、同じ地図になる）
//   - 画像: 画素を読んで比べる所を、まとめて外に任せる（画面が止まらないように、Web Worker で動かすため）
// 気づきが結び付いた部品は、場を読む受け口では返さないので、電球の点から決める（決まり「気づきを、どの部品に結び付けるか」の仮の答えと同じ）。

/** 比べる物を集める道具 */
export type CompareTools = {
  /** 前の画面の版のファイル */
  readBefore: (version: Version) => Promise<Blob>
  /** HTML の部品の地図。測れない時は null */
  layoutOf: (file: Blob, width: HtmlWidth, screen?: string | null) => Promise<Layout | null>
  /** 画像を2つ比べる */
  compareImages: (before: Blob, after: Blob, notices: CandidateNotice[]) => Promise<Comparison>
}

/** 気づきの電球を、比べる計算に渡す形にする（点は、前の画面の左上からの割合 %） */
export function toCandidateNotices(bulbs: BulbOnScreen[]): CandidateNotice[] {
  return bulbs.map(({ notice, point }) => ({ number: notice.number, point: [point[0], point[1]] }))
}

/** 前の画面と修正後の画面を比べる */
export async function compareScreens(before: Version, after: AfterScreen, notices: CandidateNotice[], tools: CompareTools): Promise<Comparison> {
  const beforeKind = before.kind === 'html' ? 'html' : 'image'
  if (beforeKind !== after.kind) {
    const empty = (kind: 'image' | 'html'): CandidateVersion => (kind === 'html' ? { kind, layout: null } : { kind, pixels: null })
    return compareVersions(empty(beforeKind), empty(after.kind), notices)
  }
  const file = await tools.readBefore(before)
  if (after.kind === 'image') return tools.compareImages(file, after.file, notices)
  // 修正後の出る幅が無い時は、前の版と同じ幅（版にする時の決め方 htmlWidthFor と同じ）
  const beforeWidth = before.htmlWidth ?? 'phone'
  const [prev, next] = await Promise.all([tools.layoutOf(file, beforeWidth, screenOfVersion(before) ?? null), tools.layoutOf(after.file, after.htmlWidth ?? beforeWidth, screenOfAfter(after) ?? null)])
  return compareVersions({ kind: 'html', layout: prev }, { kind: 'html', layout: next }, notices)
}
