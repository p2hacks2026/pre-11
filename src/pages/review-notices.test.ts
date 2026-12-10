import { describe, expect, it } from 'vitest'
import type { Notice } from '../api/places.ts'
import type { Line } from './review-lines.ts'
import { addNotice, afterPlaced, beforePlace, markPoint } from './review-notices.ts'

const line = (points: [number, number][]): Line => ({ color: '#e53935', width: 2, points })
const a = line([[10, 20], [30, 40]])
const b = line([[50, 5], [60, 70]])
const sketchLine = line([[5, 5], [95, 95]])
const ready = { lines: [a, b], sketch: [] as Line[], word: ' 一言 ', name: ' 見る人 ', hasPlace: true, placing: false }

describe('「気づきとして置く」を押した時（beforePlace）', () => {
  it('置く前の線の全部と一言を、気づき1つとして送る。一言と名前の前後の空白は除く', () => {
    expect(beforePlace(ready)).toEqual({ do: 'send', notice: { lines: [a, b], word: '一言', sketch: [] }, name: '見る人' })
  })

  it('一言が無くても、送る', () => {
    expect(beforePlace({ ...ready, word: '' })).toEqual({ do: 'send', notice: { lines: [a, b], word: '', sketch: [] }, name: '見る人' })
  })

  it('ミニスペースの絵も、気づきと一緒に送る（決まり「ミニスペース」）', () => {
    expect(beforePlace({ ...ready, sketch: [sketchLine] })).toMatchObject({ do: 'send', notice: { sketch: [sketchLine] } })
  })

  it('線が1本も無い時は、何もしない', () => {
    expect(beforePlace({ ...ready, lines: [] })).toEqual({ do: 'none' })
  })

  it('場が無い時と、置いている途中の時は、何もしない', () => {
    expect(beforePlace({ ...ready, hasPlace: false })).toEqual({ do: 'none' })
    expect(beforePlace({ ...ready, placing: true })).toEqual({ do: 'none' })
  })

  it('名前を入れていない端末は、名前を入れる画面へ', () => {
    expect(beforePlace({ ...ready, name: ' ' })).toEqual({ do: 'go', to: '/name' })
  })
})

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

describe('印を付ける所（markPoint）', () => {
  it('線の上の、いちばん上の点', () => {
    expect(markPoint([a])).toEqual([10, 20])
    expect(markPoint([a, b])).toEqual([50, 5])
  })

  it('左上から右下への斜めの線でも、線から離れた角には付けない', () => {
    expect(markPoint([line([[10, 10], [90, 90]])])).toEqual([10, 10])
  })

  it('同じ高さの点が、いくつもある時は、いちばん右', () => {
    expect(markPoint([line([[10, 30], [40, 30], [20, 60]])])).toEqual([40, 30])
  })

  it('点が、とても多くても、求められる', () => {
    const many = line(Array.from({ length: 200_000 }, (_, index): [number, number] => [index % 100, 50]))
    expect(markPoint([many])).toEqual([99, 50])
  })
})
