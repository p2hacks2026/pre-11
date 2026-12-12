import { describe, expect, it } from 'vitest'
import app from '../App.tsx?raw'
import { frameName } from '../pages/html-frame.ts'
import { SCREEN_PATTERNS, isKnownScreen, screenOfFrameName } from './screen.ts'

// この道具自身を HTML 1枚にして動かす時の、移った先の画面のタブ（決まり「移った先の画面」）の扱い。

describe('枠の名前から、移った先の画面の path を取り出す（screenOfFrameName）', () => {
  it('frameName が作った名前（hash があっても）から、path を取り出す', () => {
    expect(screenOfFrameName(frameName('/review/sampleplace00001', '') ?? '')).toBe('/review/sampleplace00001')
    expect(screenOfFrameName(frameName('/help', '#top') ?? '')).toBe('/help')
  })

  it('移った先のタブでない名前（空、ほかの名前、path でない物）は null', () => {
    expect(screenOfFrameName('')).toBeNull()
    expect(screenOfFrameName('somewhere')).toBeNull()
    expect(screenOfFrameName('pre-11:hash:#top')).toBeNull()
    expect(screenOfFrameName('pre-11:screen:cart')).toBeNull()
  })
})

describe('この道具にある行き先か（isKnownScreen）', () => {
  it('8つの画面の行き先は、すべて合う', () => {
    for (const path of ['/', '/name', '/new', '/github', '/help', '/review/sampleplace00001', '/review/sampleplace00001/detail/2', '/review/sampleplace00001/history']) {
      expect(isKnownScreen(path), path).toBe(true)
    }
  })

  it('無い行き先は合わない', () => {
    for (const path of ['/nope', '/review', '/review/a/b/c', '/help/x']) expect(isKnownScreen(path), path).toBe(false)
  })

  it('SCREEN_PATTERNS は、App.tsx の行き先と同じ（画面を足した時に、ここの直し忘れに気づく）', () => {
    const found = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((match) => match[1])
    // 気づきの詳細は、レビューの場の中に入れた行き先（detail/:noticeId）
    const full = found.map((path) => (path.startsWith('detail/') ? `/review/:placeId/${path}` : path))
    expect([...full].sort()).toEqual([...SCREEN_PATTERNS].sort())
  })
})
