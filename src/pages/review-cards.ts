import type { Line } from '../../shared/notices.ts'
import type { NoticeOnVersion } from './review-follow.ts'

// 決まり「気づきのカード」。置いた気づきは、その気づきが出ている、いちばん新しい版の画面の横に、カード1つとして出る。
// 出る側は、その版での、気づきの線の全部を囲む四角の真ん中が、画面の幅を3つに分けた右の1つにある時は右、それ以外の時は左。
// 同じ側にいくつもある時は、線の位置が上の物から、縦に並べる（「まだ決めていないこと」の仮の答え）。
// 判断は、画面の部品（ReviewPage.tsx）の外に置く。計算だけなので、テストで確かめられる。線の点は、画面の左上からの割合（0〜100）

export type CardSide = 'left' | 'right'

/** 線の全部を囲む四角。線が無い時は null */
function boxOf(lines: Line[]): { left: number; right: number; top: number } | null {
  const points = lines.flatMap((line) => line.points)
  if (points.length === 0) return null
  return {
    left: Math.min(...points.map(([x]) => x)),
    right: Math.max(...points.map(([x]) => x)),
    top: Math.min(...points.map(([, y]) => y)),
  }
}

/** カードが出る側。囲む四角の真ん中が、幅の右の 3 分の 1 にある時は右、それ以外（線が無い時も）は左 */
export function cardSide(lines: Line[]): CardSide {
  const box = boxOf(lines)
  if (!box) return 'left'
  return (box.left + box.right) / 2 >= (100 * 2) / 3 ? 'right' : 'left'
}

/** 縦に並べる順の基準。線の位置（囲む四角の上の端）。線が無い時は、いちばん上 */
const topOf = (lines: Line[]) => boxOf(lines)?.top ?? 0

/** 版1つの横に出るカード。左右それぞれ、線の位置が上の物から */
export type CardsOnVersion = { left: NoticeOnVersion[]; right: NoticeOnVersion[] }

/**
 * 版ごとの気づき（出ている版ごとに分けた物）から、版ごとのカードを決める。
 * カードは、その気づきが出ている版のうち、いちばん新しい版にだけ出る（付いてきた気づきは新しい版へ移り、付いてこなかった気づきは前の版に残る）。
 * 出ている版は、画面に並べている版だけ（まだ並べていない新しい版は、渡さない）
 */
export function cardsByVersion(groups: Map<number, NoticeOnVersion[]>): Map<number, CardsOnVersion> {
  // 気づきごとの、いちばん新しい版
  const newest = new Map<number, number>()
  for (const [versionNumber, list] of groups) {
    for (const { notice } of list) newest.set(notice.number, Math.max(newest.get(notice.number) ?? versionNumber, versionNumber))
  }
  const cards = new Map<number, CardsOnVersion>()
  for (const [versionNumber, list] of groups) {
    const here = list.filter(({ notice }) => newest.get(notice.number) === versionNumber)
    if (here.length === 0) continue
    const sorted = [...here].sort((a, b) => topOf(a.lines) - topOf(b.lines) || a.notice.number - b.notice.number)
    cards.set(versionNumber, {
      left: sorted.filter(({ lines }) => cardSide(lines) === 'left'),
      right: sorted.filter(({ lines }) => cardSide(lines) === 'right'),
    })
  }
  return cards
}
