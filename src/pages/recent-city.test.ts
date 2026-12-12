import { describe, expect, it } from 'vitest'
import { recentBuildings, tagShift, tagSide, windowLabel, windowState } from './recent-city.ts'

const place = (index: number) => ({ placeId: `p${index}`, fileName: `f${index}.png`, repo: null })
const list = (count: number) => Array.from({ length: count }, (_, index) => place(index))

describe('前に入った場のビル群', () => {
  it('場の数だけ窓があり、新しい順のまま、左のビルから詰まる', () => {
    for (const count of [1, 2, 5, 6, 7, 20]) {
      const flat = recentBuildings(list(count)).flatMap((building) => building.places)
      expect(flat.map((one) => one.placeId)).toEqual(list(count).map((one) => one.placeId))
    }
  })

  it('場が無ければ、ビルも無い', () => {
    expect(recentBuildings([])).toEqual([])
  })

  it('ビルの列の数は、窓の数を超えない（空の窓は作らない）。屋上の形は夜の街と同じ決まりで、隣と違う', () => {
    const buildings = recentBuildings(list(20))
    for (const building of buildings) expect(building.cols).toBeLessThanOrEqual(building.places.length)
    expect(recentBuildings(list(1))[0].cols).toBe(1)
    expect(new Set(buildings.map((one) => one.shape.roof)).size).toBeGreaterThan(1)
  })
})

describe('窓の状態と読み上げ', () => {
  const counts = new Map([
    ['p0', { placeId: 'p0', open: 2, lit: 1 }],
    ['p1', { placeId: 'p1', open: 0, lit: 0 }],
  ])

  it('灯った明かりがあれば lit、0 なら dark、読めたのに載っていなければ gone、読めていない間は dark', () => {
    expect(windowState(counts, 'p0')).toBe('lit')
    expect(windowState(counts, 'p1')).toBe('dark')
    expect(windowState(counts, 'p2')).toBe('gone')
    expect(windowState(null, 'p0')).toBe('dark')
  })

  it('読み上げは、名前と2つの数。無くなった場は「この場は、開けません」。数が無い間は名前だけ', () => {
    expect(windowLabel(place(0), counts)).toBe('f0.png。解決していない気づき 2、灯った明かり 1')
    expect(windowLabel(place(2), counts)).toBe('この場は、開けません')
    expect(windowLabel({ ...place(0), repo: 'o/r' }, null)).toBe('o/r f0.png')
  })
})

describe('札を画面に収める', () => {
  it('はみ出していない時は、動かさない', () => {
    expect(tagShift(50, 286, 375)).toBe(0)
  })

  it('左にはみ出す時は右へ、右にはみ出す時は左へ寄せ、余白を残す', () => {
    expect(tagShift(-30, 206, 375)).toBe(38)
    expect(tagShift(160, 396, 375)).toBe(-29)
  })

  it('札が画面より広い時は、左の余白に合わせる', () => {
    expect(tagShift(0, 400, 360)).toBe(8)
  })
})

describe('札を窓の上に出すか、下に出すか', () => {
  it('下に収まる時は下、収まらず上に収まる時は上、どちらも収まらない時は下', () => {
    expect(tagSide(100, 144, 150, 600)).toBe('below')
    expect(tagSide(450, 494, 150, 600)).toBe('above')
    expect(tagSide(50, 94, 150, 120)).toBe('below')
  })
})
