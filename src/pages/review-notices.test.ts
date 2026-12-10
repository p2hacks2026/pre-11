import { describe, expect, it } from 'vitest'
import type { Notice } from '../api/places.ts'
import type { Line } from './review-lines.ts'
import { addNotice, afterPlaced } from './review-notices.ts'

const line = (points: [number, number][]): Line => ({ color: '#e53935', width: 2, points })
const a = line([[10, 20], [30, 40]])
const b = line([[50, 5], [60, 70]])

describe('置けた時（afterPlaced）', () => {
  it('送った線を、置く前の線から除く', () => {
    expect(afterPlaced({ lines: [a, b], stroke: null }, [a, b])).toEqual({ lines: [], stroke: null })
  })

  it('送っている間に描いた線と、なぞっている途中の線は、残す', () => {
    const c = line([[1, 1], [2, 2]])
    const stroke = { pointerId: 1, captured: true, line: line([[3, 3]]) }
    expect(afterPlaced({ lines: [a, b, c], stroke }, [a, b])).toEqual({ lines: [c], stroke })
  })
})

describe('置いた気づきを足す（addNotice）', () => {
  const notice = (number: number): Notice => ({ number, versionNumber: 1, lines: [a], word: '', createdAt: '', createdBy: '見る人', lit: false, bangs: 1, answers: [] })

  it('番号の順に並べる。同じ番号の物は、2つにしない', () => {
    expect(addNotice([notice(1)], notice(2)).map((one) => one.number)).toEqual([1, 2])
    expect(addNotice([notice(2)], notice(1)).map((one) => one.number)).toEqual([1, 2])
    expect(addNotice([notice(1)], notice(1))).toHaveLength(1)
  })
})

