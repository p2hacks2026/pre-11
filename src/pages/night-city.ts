import type { Notice } from '../api/places.ts'
import { isSolved } from './review-bulbs.ts'

// 夜の街（決まり「夜の街」）の計算。灯った窓の数は、その場で解決した気づきの数。

/** ビル1つの窓の数（「まだ決めていないこと」の仮の答え） */
export const WINDOWS_PER_BUILDING = 8
/** 初めから建っているビルの数（同じく、仮の答え） */
export const FIRST_BUILDINGS = 3

/**
 * ビルごとの窓。窓は、解決した気づきの番号か、灯っていない窓（null）。
 * 解決した順（版の順。同じ版は番号の順）に、左のビルから灯る。後から解決しても、前に灯った窓は動かない。
 * 窓が全部灯って足りなくなったら、ビルが増える
 */
export function cityBuildings(notices: Notice[]): (number | null)[][] {
  const solved = notices
    .filter(isSolved)
    .sort((a, b) => (a.solvedVersion ?? 0) - (b.solvedVersion ?? 0) || a.number - b.number)
    .map((notice) => notice.number)
  const count = Math.max(FIRST_BUILDINGS, Math.ceil(solved.length / WINDOWS_PER_BUILDING))
  return Array.from({ length: count }, (_, building) =>
    Array.from({ length: WINDOWS_PER_BUILDING }, (_, index) => solved[building * WINDOWS_PER_BUILDING + index] ?? null),
  )
}

/** 運んでいる途中に、次の解決をした時: 前の分も残して、一緒に運ぶ（前の窓が、運ばれないまま灯らないように） */
export function addCarried<T extends { number: number }>(now: T[] | null, more: T[]): T[] | null {
  const all = [...(now ?? []).filter((one) => !more.some((added) => added.number === one.number)), ...more]
  return all.length > 0 ? all : null
}

/** ビル1つの形（絵の見た目だけ。窓の数と並びは変えない）。窓は、いつも WINDOWS_PER_BUILDING 個 */
export type BuildingShape = {
  /** 窓の列の数（行は、窓の数から決まる） */
  cols: 2 | 3 | 4
  /** 窓の上に足す、窓の無い階の高さ（px）。高い・低いの違い */
  rise: number
  /** 屋上の形 */
  roof: 'antenna' | 'tank' | 'step' | 'crown'
  /** 壁の色の濃淡 */
  tone: 0 | 1 | 2
}

/** 初めの 7 つ。隣り合うビルが、同じ形にならない並び */
const SHAPES: BuildingShape[] = [
  { cols: 3, rise: 18, roof: 'step', tone: 0 },
  { cols: 2, rise: 76, roof: 'crown', tone: 1 },
  { cols: 4, rise: 0, roof: 'tank', tone: 2 },
  { cols: 2, rise: 30, roof: 'antenna', tone: 0 },
  { cols: 3, rise: 54, roof: 'tank', tone: 1 },
  { cols: 4, rise: 22, roof: 'step', tone: 2 },
  { cols: 2, rise: 48, roof: 'antenna', tone: 1 },
]

/** ビルの形は、ビルの番号だけで決まる（開くたびに変わらない）。8 つ目からは、同じ形の列に、高さの違いを足す */
export function buildingShape(index: number): BuildingShape {
  const base = SHAPES[index % SHAPES.length]
  const lap = Math.floor(index / SHAPES.length)
  return lap === 0 ? base : { ...base, rise: base.rise + ((lap * 3 + (index % SHAPES.length)) % 4) * 10 }
}
