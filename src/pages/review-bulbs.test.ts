import { describe, expect, it } from 'vitest'
import type { Line } from '../../shared/notices.ts'
import type { Notice } from '../api/places.ts'
import { beforePut, bulbLine, bulbMessages, bulbPoint, bulbsOnLatest, countNotices, pointOn } from './review-bulbs.ts'

// 決まり「気づきの置き方」「レビューの場の並び」「電球と画面の位置」「数」（7版）の計算

const line = (points: [number, number][]): Line => ({ color: '#e53935', width: 2, points })
const notice = (number: number, lines: Line[], more: Partial<Notice> = {}): Notice => ({
  number,
  versionNumber: 1,
  lines,
  word: `一言 ${number}`,
  createdAt: '',
  createdBy: '置く人',
  lit: false,
  fixed: false,
  bangs: 1,
  answers: [],
  ...more,
})
const stay = { sx: 1, sy: 1, tx: 0, ty: 0 }

describe('電球を送る線（bulbLine）と、電球を出す所（bulbPoint）', () => {
  it('電球は、押した所の点を2つ並べた線1本で送る（線は点が2つ以上の決まりを通すため）', () => {
    expect(bulbLine([12.5, 40])).toEqual({ color: '#e53935', width: 2, points: [[12.5, 40], [12.5, 40]] })
  })

  it('電球の線の電球は、押した所そのものに出る', () => {
    expect(bulbPoint([bulbLine([12.5, 40])])).toEqual([12.5, 40])
  })

  it('7版より前の気づき（線を描いた物）は、線の全部を囲む四角の真ん中に出る', () => {
    expect(bulbPoint([line([[10, 20], [30, 40]]), line([[50, 10], [60, 30]])])).toEqual([35, 25])
  })

  it('線が無い時は、左上', () => {
    expect(bulbPoint([])).toEqual([0, 0])
  })
})

describe('いちばん新しい版の画面に出す電球（bulbsOnLatest）', () => {
  it('解決していない気づきの全部が出る。解決した気づき（7版より前の「直す!」も）は出ない', () => {
    const bulbs = bulbsOnLatest([notice(1, [bulbLine([10, 10])]), notice(2, [bulbLine([20, 20])], { fixed: true })], 1)
    expect(bulbs.map((bulb) => bulb.notice.number)).toEqual([1])
  })

  it('並びは、電球が上にある気づきから。同じ高さは左から、それも同じなら番号の順', () => {
    const bulbs = bulbsOnLatest(
      [notice(1, [bulbLine([50, 80])]), notice(2, [bulbLine([70, 10])]), notice(3, [bulbLine([20, 10])]), notice(4, [bulbLine([20, 10])])],
      1,
    )
    expect(bulbs.map((bulb) => bulb.notice.number)).toEqual([3, 4, 2, 1])
  })

  it('付いてきた気づきは、いちばん新しい版の上の動かし方で、動いた先に出る', () => {
    const moved = notice(1, [bulbLine([10, 10])], {
      appearances: [
        { versionNumber: 1, move: stay },
        { versionNumber: 2, move: { sx: 1, sy: 1, tx: 5, ty: 20 } },
      ],
    })
    expect(bulbsOnLatest([moved], 2)[0].point).toEqual([15, 30])
  })

  it('いちばん新しい版に出ていない気づき（6版で付いてこなかった物）も、最後に出ていた版の上と同じ割合の所に出る', () => {
    const left = notice(1, [bulbLine([10, 10])], {
      appearances: [
        { versionNumber: 1, move: stay },
        { versionNumber: 2, move: { sx: 1, sy: 1, tx: 0, ty: 30 } },
      ],
    })
    expect(bulbsOnLatest([left], 3)[0].point).toEqual([10, 40])
  })

  it('動いた先が画面の外に出た時は、画面の端に出す', () => {
    const out = notice(1, [bulbLine([90, 95])], { appearances: [{ versionNumber: 2, move: { sx: 1, sy: 1, tx: 30, ty: 20 } }] })
    expect(bulbsOnLatest([out], 2)[0].point).toEqual([100, 100])
  })
})

describe('数（countNotices）', () => {
  it('気づきの数は解決していない物、灯った明かりの数は解決した物', () => {
    expect(countNotices([notice(1, []), notice(2, [], { fixed: true }), notice(3, [])])).toEqual({ open: 2, lit: 1 })
  })

  it('気づきが無い時は、どちらも 0', () => {
    expect(countNotices([])).toEqual({ open: 0, lit: 0 })
  })
})

describe('「のせる」を押した時（beforePut）', () => {
  const ready = { draft: { point: [30, 40] as [number, number], word: ' 端が切れている ' }, name: ' 見る人 ', hasPlace: true, putting: false }

  it('電球の線と一言を、気づき1つとして送る。一言と名前の前後の空白は除く', () => {
    expect(beforePut(ready)).toEqual({ do: 'send', notice: { lines: [bulbLine([30, 40])], word: '端が切れている', sketch: [] }, name: '見る人' })
  })

  it('一言が空の時は、置かず、「気づいた事を書いてください」と出す', () => {
    expect(beforePut({ ...ready, draft: { ...ready.draft, word: '  ' } })).toEqual({ do: 'show', message: '気づいた事を書いてください' })
    expect(bulbMessages.emptyWord).toBe('気づいた事を書いてください')
  })

  it('名前を入れていない端末は、名前を入れる画面へ', () => {
    expect(beforePut({ ...ready, name: ' ' })).toEqual({ do: 'go', to: '/name' })
  })

  it('場が無い時と、置いている途中の時は、何もしない', () => {
    expect(beforePut({ ...ready, hasPlace: false })).toEqual({ do: 'none' })
    expect(beforePut({ ...ready, putting: true })).toEqual({ do: 'none' })
  })
})

describe('押した所の割合（pointOn）', () => {
  const box = { left: 100, top: 50, width: 400, height: 800 }

  it('画面（または中身の層）の左上からの割合にする。少数第2位まで', () => {
    expect(pointOn(200, 250, box)).toEqual([25, 25])
    expect(pointOn(101, 51, box)).toEqual([0.25, 0.13])
  })

  it('画面の外は、端に収める', () => {
    expect(pointOn(0, 2000, box)).toEqual([0, 100])
  })

  it('大きさが 0 の時は、0', () => {
    expect(pointOn(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual([0, 0])
  })
})
