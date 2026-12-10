import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { ChangedArea, Comparison } from '../../shared/candidates.ts'
import { AreaFrames, MeasureNote, Sweep } from './SolveMeasure.tsx'
import { SWEEP_MS, countText, measureState, noteLines, shiftText } from './solve-measure.ts'

const area = (reason: ChangedArea['reason'], notices: number[] = []): ChangedArea => ({
  on: reason === 'gone' ? 'prev' : 'next',
  box: { x: 10, y: 20, width: 30, height: 5 },
  reason,
  notices,
})
const result = (over: Partial<Comparison> = {}): Comparison => ({
  compared: true,
  reason: null,
  kind: 'image',
  areas: [],
  shift: { dx: 0, dy: 0 },
  judgements: [],
  candidates: [],
  ...over,
})

describe('下の文（決まり「測っている所」）', () => {
  it('全体のずれは、向きと大きさ。無い時は「ありません」', () => {
    expect(shiftText({ dx: 0, dy: 24 })).toBe('全体が、下へ 24px ずれています')
    expect(shiftText({ dx: -3.2, dy: -8.4 })).toBe('全体が、左へ 3px、上へ 8px ずれています')
    expect(shiftText({ dx: 0.2, dy: 0 })).toBe('全体のずれは、ありません')
  })

  it('変わった所の数と、そのうち気づきがある所の数', () => {
    expect(countText([area('pixels', [1]), area('pixels', [2, 3]), area('pixels')])).toBe('変わった所: 3つ。そのうち、気づきがある所: 2つ')
    expect(countText([area('pixels')])).toBe('変わった所: 1つ。そのうち、気づきがある所: 0')
    expect(countText([])).toBe('変わった所は、見つかりませんでした')
  })

  it('画像はずれの文が先。HTML は、ずれの文を出さない', () => {
    expect(noteLines({ state: 'done', comparison: result({ shift: { dx: 0, dy: 24 } }) })).toEqual(['全体が、下へ 24px ずれています', '変わった所は、見つかりませんでした'])
    expect(noteLines({ state: 'done', comparison: result({ kind: 'html', shift: null }) })).toEqual(['変わった所は、見つかりませんでした'])
  })
})

describe('今、何を出すか', () => {
  it('比べ終わっていても、線がなぞり終わるまでは「比べています」', () => {
    expect(noteLines(measureState(false, true, result()))).toEqual(['比べています'])
    expect(noteLines(measureState(false, false, undefined))).toEqual(['比べています'])
    expect(measureState(false, false, result()).state).toBe('done')
  })

  it('種類が違う時は、なぞらずに、すぐ文を出す', () => {
    expect(noteLines(measureState(true, true, undefined))).toEqual(['種類が違うので、比べていません'])
  })

  it('比べられなかった時は、何も言わない（見つからなかった、とは言わない）', () => {
    expect(noteLines(measureState(false, false, null))).toEqual([])
    expect(noteLines(measureState(false, false, result({ compared: false, reason: 'size_mismatch' })))).toEqual([])
  })
})

describe('画面に出る物', () => {
  it('なぞる線は、1.5 秒', () => {
    expect(SWEEP_MS).toBe(1500)
    expect(renderToString(<Sweep />)).toContain('animation-duration:1500ms')
  })

  it('枠は、画面の割合の所に出て、気づきがある所は太い線。札は、理由ごと', () => {
    const html = renderToString(<AreaFrames areas={[area('text', [1]), area('size'), area('gone'), area('pixels')]} />)
    expect(html).toContain('left:10%;top:20%;width:30%;height:5%')
    expect([...html.matchAll(/data-reason="(\w+)" data-noticed="(\w+)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ['text', 'true'],
      ['size', 'false'],
      ['gone', 'false'],
      ['pixels', 'false'],
    ])
    expect(html.match(/<b[^>]*>[^<]*<\/b>/g)?.map((b) => b.replace(/<[^>]+>/g, ''))).toEqual(['文字が変わった', '大きさが変わった', '無くなった'])
    expect(html).not.toMatch(/<button|<a |onclick/i)
  })

  it('下の文は、読み上げの対象', () => {
    expect(renderToString(<MeasureNote measure={{ state: 'measuring' }} />)).toMatch(/role="status"[^>]*>.*比べています/)
  })
})
