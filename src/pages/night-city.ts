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
