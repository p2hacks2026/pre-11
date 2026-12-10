import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice } from '../api/places.ts'
import { addCarried, cityBuildings } from './night-city.ts'
import NightCity from './NightCity.tsx'

// 決まり「夜の街」

const notice = (number: number, solvedVersion: number | null = null): Notice => ({
  number,
  versionNumber: 1,
  lines: [],
  word: '',
  createdAt: '',
  createdBy: '見る人',
  fixed: solvedVersion !== null,
  solvedVersion,
  lit: false,
  bangs: 1,
  answers: [],
})
const solvedNotices = (count: number) => Array.from({ length: count }, (_, index) => notice(index + 1, 2))
const lit = (buildings: (number | null)[][]) => buildings.flat().filter((one) => one !== null)

describe('夜の街の窓', () => {
  it('解決した気づきが無い時は、ビル3つで、窓は1つも灯っていない', () => {
    const buildings = cityBuildings([notice(1), notice(2)])
    expect(buildings).toHaveLength(3)
    expect(buildings.every((windows) => windows.length === 8)).toBe(true)
    expect(lit(buildings)).toEqual([])
  })

  it('灯った窓の数は、解決した気づきの数。解決した順に灯り、前に灯った窓は動かない', () => {
    const first = [notice(1), notice(2, 2), notice(3)]
    expect(lit(cityBuildings(first))).toEqual([2])
    expect(lit(cityBuildings([notice(1, 3), notice(2, 2), notice(3, 3)]))).toEqual([2, 1, 3])
  })

  it('窓が全部灯った後に、もう1つ解決すると、ビルが1つ増えて、その窓が1つ灯る', () => {
    expect(cityBuildings(solvedNotices(24))).toHaveLength(3)
    const grown = cityBuildings(solvedNotices(25))
    expect(grown).toHaveLength(4)
    expect(lit([grown[3]])).toEqual([25])
  })

  it('運んでいる途中に、次の解決をしても、前の分は運ぶ物に残る', () => {
    expect(addCarried(null, [])).toBeNull()
    expect(addCarried([{ number: 1 }], [{ number: 2 }])).toEqual([{ number: 1 }, { number: 2 }])
    expect(addCarried([{ number: 1 }], [])).toEqual([{ number: 1 }])
  })

  const render = (notices: Notice[], waiting?: number[]) =>
    renderToString(
      <StaticRouter location="/review/abc123">
        <NightCity notices={notices} placePath="/review/abc123" waiting={waiting} />
      </StaticRouter>,
    )
  const links = (html: string) => html.match(/<a\b[^>]*data-part="city-window"[^>]*>/g) ?? []

  it('灯った窓を押すと、その気づきの詳細へ。灯っていない窓は押せない', () => {
    const html = render([notice(1), notice(2, 2)])
    expect(links(html)).toHaveLength(1)
    expect(links(html)[0]).toContain('href="/review/abc123/detail/2"')
    expect(html).toContain('data-lit="true"')
  })

  it('案内役が運んでいる間は、その窓は灯らない', () => {
    const html = render([notice(1, 2), notice(2, 2)], [2])
    expect(links(html)).toHaveLength(1)
    expect(html).toContain('data-waiting="2"')
  })
})
