import { moveLines } from '../../shared/follow.ts'
import type { Line, Point } from '../../shared/notices.ts'
import { type Notice, appearancesOf } from '../api/places.ts'
import { markPoint } from './review-notices.ts'

// 気づきが、どの版に、どの所に出るか（決まり「気づきが付いてくる」）。
// 付いてくるかと、付いてきた先は、版を足した時に Worker が決めて返す（shared/follow.ts）。ここでは、返ってきた物を、版ごとに分ける。
// 判断は、画面の部品（ReviewPage.tsx）の外に置く。計算だけなので、テストで確かめられる。

/** 版1つの上に出る、気づき1つ。lines は、その版の上の線（割合）。mark は、印の位置 */
export type NoticeOnVersion = { notice: Notice; lines: Line[]; mark: Point }

/** 気づきを、出ている版ごとに分ける。付いてきた版の上の線は、置いた版の線を、その版の動かし方で動かした物 */
export function noticesByVersion(notices: Notice[]): Map<number, NoticeOnVersion[]> {
  const grouped = new Map<number, NoticeOnVersion[]>()
  for (const notice of notices) {
    for (const appearance of appearancesOf(notice)) {
      const lines = moveLines(notice.lines, appearance.move)
      const list = grouped.get(appearance.versionNumber) ?? []
      list.push({ notice, lines, mark: markPoint(lines) })
      grouped.set(appearance.versionNumber, list)
    }
  }
  return grouped
}

/**
 * 付いてこなかった気づきの数。いちばん新しい版に出ていない、「直す!」が付いていない気づき。
 * 版が1つの場では、どの気づきも、いちばん新しい版に出ているので 0
 */
export function leftBehindCount(notices: Notice[], latestNumber: number | undefined): number {
  if (latestNumber === undefined) return 0
  return notices.filter((notice) => notice.fixed !== true && !appearancesOf(notice).some((appearance) => appearance.versionNumber === latestNumber)).length
}

/** 新しい版ができた時に出す文。付いてこなかった気づきが無い時は、出さない（空） */
export function leftBehindMessage(count: number): string {
  return count > 0 ? `付いてこなかった気づきが ${count} 個あります` : ''
}
