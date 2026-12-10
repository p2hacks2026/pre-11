import { describe, expect, it } from 'vitest'
import type { Comparison } from '../../shared/candidates.ts'
import type { HtmlWidth } from '../../shared/files.ts'
import type { Layout, Part } from '../../shared/layout.ts'
import type { Notice, Version } from '../api/places.ts'
import type { BulbOnScreen } from './review-bulbs.ts'
import { type CompareTools, compareScreens, toCandidateNotices } from './solve-compare.ts'
import type { AfterScreen } from './use-solve-compare.ts'

// 決まり「解決の候補」の、比べる物を集める順番

const version = (kind: string, htmlWidth?: HtmlWidth): Version => ({
  number: 3,
  kind,
  fileName: kind === 'html' ? 'a.html' : 'a.png',
  fileUrl: '/api/places/p/versions/3/file',
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '作る人',
  ...(htmlWidth ? { htmlWidth } : {}),
})
const afterOf = (kind: 'image' | 'html', htmlWidth?: HtmlWidth): AfterScreen => ({
  file: new File([kind === 'html' ? '<p>後</p>' : 'png'], kind === 'html' ? 'b.html' : 'b.png'),
  kind,
  htmlWidth,
  github: null,
})
const bulb = (number: number, point: [number, number]): BulbOnScreen => ({ notice: { number } as Notice, point })

const button = (text: string, over: Partial<Part> = {}): Part => ({ tag: 'button', text, x: 100, y: 200, w: 120, h: 40, ...over })
const layout = (...parts: Part[]): Layout => ({ width: 400, height: 800, parts })
// ボタンの真ん中（160, 220）は、400×800 の (40%, 27.5%)
const onButton = bulb(1, [40, 27.5])
const elsewhere = bulb(2, [10, 90])

/** 呼ばれた物を残す道具。HTML の地図は、前のファイルと後のファイルで、別の物を返す */
function tools(prev: Layout | null, next: Layout | null) {
  const calls: string[] = []
  const beforeFile = new Blob(['前'])
  const imageResult = { compared: true, candidates: [9] } as Comparison
  const made: CompareTools = {
    readBefore: async (v) => {
      calls.push(`read ${v.number}`)
      return beforeFile
    },
    layoutOf: async (file, width) => {
      calls.push(`layout ${file === beforeFile ? 'before' : 'after'} ${width}`)
      return file === beforeFile ? prev : next
    },
    compareImages: async (before, after, notices) => {
      calls.push(`images ${before === beforeFile ? 'before' : '?'} ${after instanceof File ? after.name : '?'} ${notices.map((n) => n.number).join(',')}`)
      return imageResult
    },
  }
  return { calls, made, imageResult }
}

describe('比べる物を集める', () => {
  it('電球は、番号と点だけにして渡す', () => {
    expect(toCandidateNotices([onButton, elsewhere])).toEqual([
      { number: 1, point: [40, 27.5] },
      { number: 2, point: [10, 90] },
    ])
  })

  it('種類が違う時は、何も読まずに、比べなかった結果を返す（候補は空）', async () => {
    for (const [before, after] of [
      [version('image'), afterOf('html', 'phone')],
      [version('html', 'pc'), afterOf('image')],
    ] as const) {
      const { calls, made } = tools(null, null)
      const result = await compareScreens(before, after, toCandidateNotices([onButton]), made)
      expect(calls).toEqual([])
      expect(result).toMatchObject({ compared: false, reason: 'kind_mismatch', kind: 'mixed', candidates: [], areas: [] })
    }
  })

  it('画像は、前の版のファイルと修正後のファイルを、画像を比べる道具に渡す', async () => {
    const { calls, made, imageResult } = tools(null, null)
    const result = await compareScreens(version('image'), afterOf('image'), toCandidateNotices([onButton, elsewhere]), made)
    expect(result).toBe(imageResult)
    expect(calls).toEqual(['read 3', 'images before b.png 1,2'])
  })

  it('HTML は、それぞれの出る幅で地図を測って比べる（ボタンの文字が変わった → 選ぶ）', async () => {
    const { calls, made } = tools(layout(button('送る')), layout(button('送信する')))
    const result = await compareScreens(version('html', 'pc'), afterOf('html', 'phone'), toCandidateNotices([onButton, elsewhere]), made)
    expect(calls).toEqual(['read 3', 'layout before pc', 'layout after phone'])
    expect(result.candidates).toEqual([1])
    expect(result.areas).toEqual([{ on: 'next', box: { x: 25, y: 25, width: 30, height: 5 }, reason: 'text', notices: [1] }])
  })

  it('HTML のボタンが動いただけの時は、選ばない', async () => {
    const { made } = tools(layout(button('送る')), layout(button('送る', { y: 500 })))
    const result = await compareScreens(version('html', 'phone'), afterOf('html', 'phone'), toCandidateNotices([onButton]), made)
    expect(result.candidates).toEqual([])
  })

  it('出る幅が無い HTML の版は、スマホの幅で測る（画面に出す時と同じ）', async () => {
    const { calls, made } = tools(layout(button('送る')), layout())
    const result = await compareScreens(version('html'), afterOf('html'), toCandidateNotices([onButton]), made)
    expect(calls).toEqual(['read 3', 'layout before phone', 'layout after phone'])
    expect(result.candidates).toEqual([1])
  })

  it('修正後に出る幅が無い時は、前の版と同じ幅で測る（版にする時と同じ）', async () => {
    const { calls, made } = tools(layout(button('送る')), layout(button('送る')))
    await compareScreens(version('html', 'pc'), afterOf('html'), toCandidateNotices([onButton]), made)
    expect(calls).toEqual(['read 3', 'layout before pc', 'layout after pc'])
  })

  it('HTML の地図を測れなかった時は、比べない（候補は空）', async () => {
    const { made } = tools(layout(button('送る')), null)
    const result = await compareScreens(version('html', 'phone'), afterOf('html', 'phone'), toCandidateNotices([onButton]), made)
    expect(result).toMatchObject({ compared: false, reason: 'no_layout', candidates: [] })
  })
})
