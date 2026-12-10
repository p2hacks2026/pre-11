import { moveLines } from '../../shared/follow.ts'
import type { Line, NoticeInput, Point } from '../../shared/notices.ts'
import { type Appearance, type Notice, appearancesOf } from '../api/places.ts'

// レビューの場の、電球とカードの計算（7版。決まり「気づきの置き方」「レビューの場の並び」「電球と画面の位置」「数」）。
// 判断は、画面の部品（ReviewPage.tsx）の外に置く。計算だけなので、テストで確かめられる。
//
// 電球は、今の受け口（POST /api/places/:placeId/notices）の「線」に入れて送る。電球1つは、同じ点が2つの線1本
// （線は点が2つ以上の決まりなので、押した所の点を2つ並べる）。点は、版の画面（HTML の版では、中身の高さいっぱいの層）の左上からの割合（%）。
// 電球を出す所は、線の全部を囲む四角の真ん中。電球の線では、押した所そのもの。
// 7版より前に置いた気づき（線を描いた物）も、同じ計算で、線の全部を囲む四角の真ん中に出す（「まだ決めていないこと」の仮の答え）

/** 電球を送る時の線の色と太さ（画面には出さない。線の形を通すための値） */
const BULB_LINE = { color: '#e53935', width: 2 }

export const bulbMessages = {
  hint: '電球を置く所を、画面の上で押してください',
  emptyWord: '気づいた事を書いてください',
  failed: '気づきを置けませんでした',
  // 押した後に、ほかの人が版を足した時（仕様書に文が無いので、仮の文）
  stale: '画面が新しくなりました。開き直してから置いてください',
}

/** 押した所の電球を、送る線にする */
export function bulbLine(point: Point): Line {
  return { ...BULB_LINE, points: [point, point] }
}

/** 電球を出す所。線の全部を囲む四角の真ん中。線が無い時は、左上 */
export function bulbPoint(lines: Line[]): Point {
  const points = lines.flatMap((line) => line.points)
  if (points.length === 0) return [0, 0]
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
}

/** 画面の上の電球1つ。point は、いちばん新しい版の上の所（割合） */
export type BulbOnScreen = { notice: Notice; point: Point }

/** 解決した気づきか（7版より前の「直す!」が付いた気づきも、解決した物として扱う） */
export const isSolved = (notice: Notice) => notice.fixed === true

/**
 * いちばん新しい版の画面に出す電球。解決していない気づきの全部。並びは、カードの順（電球が上にある物から。同じ高さは左から、番号の順）。
 * いちばん新しい版に出ていない気づき（6版で「付いてこなかった」物）は、最後に出ていた版の上と、同じ割合の所に出す（決まり「気づきが付いてくる」）
 */
export function bulbsOnLatest(notices: Notice[], latestNumber: number | undefined): BulbOnScreen[] {
  const bulbs: BulbOnScreen[] = []
  for (const notice of notices) {
    if (isSolved(notice)) continue
    const appearances = appearancesOf(notice)
    const here =
      appearances.find((one) => one.versionNumber === latestNumber) ??
      appearances.reduce<Appearance | null>((last, one) => (!last || one.versionNumber > last.versionNumber ? one : last), null)
    bulbs.push({ notice, point: clampPoint(bulbPoint(here ? moveLines(notice.lines, here.move) : notice.lines)) })
  }
  return bulbs.sort((a, b) => a.point[1] - b.point[1] || a.point[0] - b.point[0] || a.notice.number - b.notice.number)
}

/** 割合を、画面の中（0〜100）に収める（動かした先が、画面の外に出た時も、電球は画面の端に出す） */
export const clampPoint = ([x, y]: Point): Point => [Math.min(100, Math.max(0, x)), Math.min(100, Math.max(0, y))]

/** 気づきの数（解決していない物）と、灯った明かりの数（解決した物）。いくつもの版に出ている気づきも、1つと数える */
export function countNotices(notices: Notice[]): { open: number; lit: number } {
  const lit = notices.filter(isSolved).length
  return { open: notices.length - lit, lit }
}

/** 置く途中の電球と、カードに書いている一言 */
export type Draft = { point: Point; word: string }

/** 「のせる」を押した時に、次にする事 */
export type PutStep =
  /** 何もしない（場が無い時、置いている途中の時） */
  | { do: 'none' }
  /** 別の画面へ移る（名前を入れていない時） */
  | { do: 'go'; to: string }
  /** 置かずに、文を出す（一言が空の時） */
  | { do: 'show'; message: string }
  /** 気づきを送って、置く */
  | { do: 'send'; notice: NoticeInput; name: string }

/** 「のせる」を押した時。name は端末が覚えている名前、hasPlace は場を読めたか、putting は置いている途中か */
export function beforePut(input: { draft: Draft; name: string; hasPlace: boolean; putting: boolean }): PutStep {
  const { draft, name, hasPlace, putting } = input
  if (!hasPlace || putting) return { do: 'none' }
  const word = draft.word.trim()
  // 一言は、無いといけない（決まり「一言」）
  if (!word) return { do: 'show', message: bulbMessages.emptyWord }
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', notice: { lines: [bulbLine(draft.point)], word, sketch: [] }, name: name.trim() }
}

/** 押した所（画面の上の px）を、画面（または中身の層）の左上からの割合にする。少数第2位まで（線の点と同じ。2万 px の HTML でも、2 px のずれに収まる）。画面の外は、端に収める */
export function pointOn(clientX: number, clientY: number, box: { left: number; top: number; width: number; height: number }): Point {
  const ratio = (value: number, size: number) => (size > 0 ? Math.round(Math.min(100, Math.max(0, (value / size) * 100)) * 100) / 100 : 0)
  return [ratio(clientX - box.left, box.width), ratio(clientY - box.top, box.height)]
}
