import { describe, expect, it } from 'vitest'
import {
  ALWAYS_FITS,
  MAX_HEIGHT_RATE,
  MIN_BUILDING_WIDTH,
  WINDOW_GAP,
  buildingLook,
  buildingWidth,
  neighborAfterRemove,
  placeInfo,
  placeLabel,
  planBuilding,
  toggleSelected,
  windowSize,
} from './recent-city.ts'

const place = (index: number) => ({ placeId: `p${index}`, fileName: `f${index}.png`, repo: null })
const list = (count: number) => Array.from({ length: count }, (_, index) => place(index))
const loaded = new Map([
  ['p0', { placeId: 'p0', open: 2, lit: 1 }],
  ['p1', { placeId: 'p1', open: 0, lit: 0 }],
])
const counts = { state: 'loaded' as const, byId: loaded }

describe('ビルの形は、場ごとに決まる', () => {
  it('同じ場は、いつも同じ列と高さ。列は 2・3・4 のどれか', () => {
    for (const placeId of ['a', 'bbb', 'p12', 'x'.repeat(30)]) {
      expect(buildingLook(placeId)).toEqual(buildingLook(placeId))
      expect([2, 3, 4]).toContain(buildingLook(placeId).cols)
    }
  })

  it('場が増えると、2・3・4 列のビルが、どれも出る。高さにもばらつきがある', () => {
    const looks = list(40).map((one) => buildingLook(one.placeId))
    expect(new Set(looks.map((look) => look.cols))).toEqual(new Set([2, 3, 4]))
    expect(new Set(looks.map((look) => look.rise)).size).toBeGreaterThan(5)
  })

  it('列が多いほど、幅が広い。どのビルも 96px より細くない（狭い画面では下限が勝つ）', () => {
    expect(buildingWidth(2, 1600)).toBe(160)
    expect(buildingWidth(3, 1600)).toBe(200)
    expect(buildingWidth(4, 1600)).toBe(240)
    for (const cols of [2, 3, 4] as const) expect(buildingWidth(cols, 375)).toBe(MIN_BUILDING_WIDTH)
  })
})

describe('窓の数', () => {
  const view = { width: 1280, height: 800 }
  const look = (cols: 2 | 3 | 4, rise = 60) => ({ cols, rise })

  it('窓の数は、気づきの合計（解決した数だけ灯った窓、解決していない数だけ灯らない窓）', () => {
    const plan = planBuilding({ open: 3, lit: 2 }, look(3), view)
    expect(plan).toMatchObject({ lit: 2, dark: 3, more: 0 })
  })

  it('気づきが 0 の場は、窓も「＋◯」も無い', () => {
    expect(planBuilding({ open: 0, lit: 0 }, look(2), view)).toMatchObject({ lit: 0, dark: 0, more: 0 })
  })

  it('12 個までなら、どの列でも、どの画面でも、全部出る', () => {
    for (const cols of [2, 3, 4] as const) {
      for (const size of [{ width: 375, height: 667 }, { width: 800, height: 500 }, view, { width: 1920, height: 1080 }]) {
        for (let total = 1; total <= ALWAYS_FITS; total++) {
          for (const lit of [0, 1, Math.floor(total / 2), total]) {
            const plan = planBuilding({ open: total - lit, lit }, look(cols, 110), size)
            expect(plan, `${cols}列 ${total}個 ${size.width}x${size.height}`).toMatchObject({ lit, dark: total - lit, more: 0 })
          }
        }
      }
    }
  })

  it('入りきらない時は、入る分だけ出し、出せなかった数は「＋◯」（灯った窓と灯らない窓の合計）', () => {
    const plan = planBuilding({ open: 60, lit: 40 }, look(3), view)
    expect(plan.more).toBeGreaterThan(0)
    expect(plan.lit + plan.dark + plan.more).toBe(100)
  })

  it('入りきらない時も、割合は元に近く、どちらかが1つでもあれば、その窓を1つ以上出す', () => {
    const half = planBuilding({ open: 50, lit: 50 }, look(3), view)
    expect(Math.abs(half.lit - half.dark)).toBeLessThanOrEqual(1)
    const fewLit = planBuilding({ open: 99, lit: 1 }, look(3), view)
    expect(fewLit.lit).toBe(1)
    expect(fewLit.dark).toBeGreaterThan(0)
    const fewOpen = planBuilding({ open: 1, lit: 99 }, look(4), view)
    expect(fewOpen.dark).toBe(1)
    expect(fewOpen.lit).toBeGreaterThan(0)
    expect(planBuilding({ open: 0, lit: 100 }, look(2), view)).toMatchObject({ dark: 0 })
    expect(planBuilding({ open: 100, lit: 0 }, look(2), view)).toMatchObject({ lit: 0 })
  })

  it('ビルの高さは、画面の高さの約7割を超えない', () => {
    for (const cols of [2, 3, 4] as const) {
      for (const size of [{ width: 375, height: 667 }, view, { width: 1920, height: 1080 }]) {
        for (const total of [0, 5, 12, 30, 100, 500]) {
          const plan = planBuilding({ open: total, lit: 0 }, look(cols, 110), size)
          const shown = plan.lit + plan.dark
          const rows = Math.ceil(shown / cols)
          const cell = windowSize(cols, size.width) + WINDOW_GAP
          // 窓の行と、窓の無い所（rise）と、名前・余白（約 70px）・「＋◯」の行（22px）
          const height = rows * cell - WINDOW_GAP + plan.rise + 70 + (plan.more > 0 ? 22 : 0)
          expect(height, `${cols}列 ${total}個 ${size.width}x${size.height}`).toBeLessThanOrEqual(size.height * MAX_HEIGHT_RATE)
        }
      }
    }
  })
})

describe('数の見え方と読み上げ', () => {
  it('読めた時: 載っていれば数、載っていなければ「無い」。読んでいる間と、読めなかった時は、そのまま', () => {
    expect(placeInfo(counts, 'p0')).toEqual({ open: 2, lit: 1 })
    expect(placeInfo(counts, 'p2')).toBe('gone')
    expect(placeInfo({ state: 'loading' }, 'p0')).toBe('loading')
    expect(placeInfo({ state: 'failed' }, 'p0')).toBe('failed')
  })

  it('読み上げは、名前と2つの数。無い場は「この場は、開けません」。数が無い間は名前だけ。読めなかった時は、その文', () => {
    expect(placeLabel(place(0), { open: 2, lit: 1 })).toBe('f0.png。未解決の気づき 2、解決した気づき 1')
    expect(placeLabel({ ...place(0), repo: 'o/r' }, 'loading')).toBe('o/r f0.png')
    expect(placeLabel(place(0), 'gone')).toBe('f0.png。この場は、開けません')
    expect(placeLabel(place(0), 'failed')).toBe('f0.png。数を、読めませんでした')
  })
})

describe('選びの動き', () => {
  it('ビルを押すと選ぶ。別のビルを押すと替わる。同じビルをもう一度押すと外れる', () => {
    expect(toggleSelected(null, 'p0')).toBe('p0')
    expect(toggleSelected('p0', 'p1')).toBe('p1')
    expect(toggleSelected('p0', 'p0')).toBeNull()
  })

  it('「外す」の後は、隣のビル（右、無ければ左）に移る。1つだけなら無い', () => {
    expect(neighborAfterRemove(list(3), 'p1')).toBe('p2')
    expect(neighborAfterRemove(list(3), 'p2')).toBe('p1')
    expect(neighborAfterRemove(list(1), 'p0')).toBeNull()
    expect(neighborAfterRemove(list(3), 'zzz')).toBeNull()
  })
})
