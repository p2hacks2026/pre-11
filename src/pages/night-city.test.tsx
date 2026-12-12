import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { Notice } from '../api/places.ts'
import { addCarried, buildingShape, cityBuildings } from './night-city.ts'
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

describe('夜の街のビルの形（見た目だけ。窓の数と並びは変えない）', () => {
  it('ビルの番号だけで決まる（何度求めても同じ）', () => {
    for (let index = 0; index < 30; index++) expect(buildingShape(index)).toEqual(buildingShape(index))
  })

  it('初めの 3 つは、列の数・高さ・屋上が、どれも違う（同じ形の箱を並べない）', () => {
    const [a, b, c] = [0, 1, 2].map(buildingShape)
    expect(new Set([a.cols, b.cols, c.cols]).size).toBe(3)
    expect(new Set([a.rise, b.rise, c.rise]).size).toBe(3)
    expect(new Set([a.roof, b.roof, c.roof]).size).toBe(3)
  })

  it('隣り合うビルは、何番まで増えても、同じ形にならない', () => {
    for (let index = 0; index < 60; index++) {
      const [now, next] = [buildingShape(index), buildingShape(index + 1)]
      expect(`${now.cols}${now.roof}${now.rise}`).not.toBe(`${next.cols}${next.roof}${next.rise}`)
    }
  })

  it('描いたビルには、形の印が付き、窓の数は 8 つのまま', () => {
    const html = renderToString(
      <StaticRouter location="/review/abc123">
        <NightCity notices={[notice(1, 2)]} placePath="/review/abc123" />
      </StaticRouter>,
    )
    expect(html.match(/data-part="building"/g)).toHaveLength(3)
    expect(html).toMatch(/data-part="building" data-roof="step"/)
    expect(html.match(/data-part="city-window"|data-part="city-dark"/g)).toHaveLength(24)
  })

  it('形は、列の数と窓の無い階の高さを、ビルの style に出す。8 つ目からも、高さの違いは決めた幅の中', () => {
    const html = renderToString(
      <StaticRouter location="/review/abc123">
        <NightCity notices={[notice(1, 2)]} placePath="/review/abc123" />
      </StaticRouter>,
    )
    expect(html).toContain('--cols:3;--rise:18px')
    for (let index = 7; index < 40; index++) {
      const base = buildingShape(index % 7)
      expect(buildingShape(index).rise - base.rise).toBeGreaterThanOrEqual(0)
      expect(buildingShape(index).rise - base.rise).toBeLessThanOrEqual(30)
    }
  })
})
