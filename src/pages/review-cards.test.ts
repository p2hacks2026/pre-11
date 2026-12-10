import { describe, expect, it } from 'vitest'
import { stay } from '../../shared/follow.ts'
import type { Line } from '../../shared/notices.ts'
import type { Notice } from '../api/places.ts'
import { cardSide, cardsByVersion } from './review-cards.ts'
import { noticesByVersion } from './review-follow.ts'

const line = (points: [number, number][]): Line => ({ color: '#e53935', width: 2, points })
const notice = (number: number, lines: Line[], more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines,
  word: '',
  createdAt: '',
  createdBy: '見る人',
  lit: false,
  fixed: false,
  bangs: 1,
  answers: [],
  ...more,
})

describe('カードが出る側（cardSide）', () => {
  it('囲む四角の真ん中が、幅の右の 3 分の 1 なら右、それ以外は左（AT-2）', () => {
    expect(cardSide([line([[85, 10], [95, 20]])])).toBe('right')
    expect(cardSide([line([[45, 10], [55, 20]])])).toBe('left')
    expect(cardSide([line([[5, 10], [15, 20]])])).toBe('left')
  })

  it('真ん中は、線の全部を囲む四角で決める（線が2本でも）', () => {
    // 左の端と右の端の線 → 真ん中は 50 なので左
    expect(cardSide([line([[2, 10], [4, 12]]), line([[96, 10], [98, 12]])])).toBe('left')
    // 2 本とも右の方 → 右
    expect(cardSide([line([[60, 10], [70, 12]]), line([[90, 10], [98, 12]])])).toBe('right')
  })

  it('ちょうど 3 分の 2 の所は右。線が無い時は左', () => {
    expect(cardSide([line([[200 / 3, 10], [200 / 3, 20]])])).toBe('right')
    expect(cardSide([line([[66, 10], [66, 20]])])).toBe('left')
    expect(cardSide([])).toBe('left')
  })
})

describe('版ごとのカード（cardsByVersion）', () => {
  it('同じ側のカードは、線の位置が上の物から並ぶ', () => {
    const notices = [notice(1, [line([[10, 70], [20, 75]])]), notice(2, [line([[10, 20], [20, 25]])]), notice(3, [line([[90, 50], [95, 55]])])]
    const cards = cardsByVersion(noticesByVersion(notices)).get(1)
    expect(cards?.left.map(({ notice: one }) => one.number)).toEqual([2, 1])
    expect(cards?.right.map(({ notice: one }) => one.number)).toEqual([3])
  })

  it('付いてきた気づきのカードは、新しい版の横にだけ出る（AT-5）。付いてこなかった気づきは、前の版の横に残る（AT-6）', () => {
    const followed = notice(1, [line([[10, 20], [20, 25]])], { appearances: [{ versionNumber: 1, move: stay }, { versionNumber: 2, move: { sx: 1, sy: 1, tx: 0, ty: 10 } }] })
    const fixed = notice(2, [line([[90, 20], [95, 25]])], { fixed: true, appearances: [{ versionNumber: 1, move: stay }] })
    const cards = cardsByVersion(noticesByVersion([followed, fixed]))
    expect(cards.get(1)?.left).toEqual([])
    expect(cards.get(1)?.right.map(({ notice: one }) => one.number)).toEqual([2])
    expect(cards.get(2)?.left.map(({ notice: one }) => one.number)).toEqual([1])
  })

  it('並べていない版は渡さないので、カードは、並べている版のうち、いちばん新しい版に出る', () => {
    const followed = notice(1, [line([[10, 20], [20, 25]])], { appearances: [{ versionNumber: 1, move: stay }, { versionNumber: 2, move: stay }] })
    const groups = noticesByVersion([followed])
    groups.delete(2)
    expect(cardsByVersion(groups).get(1)?.left.map(({ notice: one }) => one.number)).toEqual([1])
  })

  it('側は、その版の上の線（付いてきて動いた後の線）で決める', () => {
    const moved = notice(1, [line([[10, 20], [20, 25]])], { appearances: [{ versionNumber: 1, move: stay }, { versionNumber: 2, move: { sx: 1, sy: 1, tx: 75, ty: 0 } }] })
    expect(cardsByVersion(noticesByVersion([moved])).get(2)?.right.map(({ notice: one }) => one.number)).toEqual([1])
  })
})
