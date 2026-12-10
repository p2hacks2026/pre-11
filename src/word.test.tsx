import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import DraftCard from './pages/DraftCard.tsx'
import { wordMaxLength } from './word.ts'

describe('決まり「一言」', () => {
  it('一言は、100文字まで', () => {
    expect(wordMaxLength).toBe(100)
  })

  // レビューの場の一言の欄は、置く途中のカード（「気づきを追加」を押して、画面の上を押した後に出る）にある
  it('レビューの場 の一言の欄（置く途中のカード）は、101文字目を入力できない（100文字までは入る）', () => {
    const html = renderToString(<DraftCard word="" message="" onWord={() => {}} onPut={() => {}} onCancel={() => {}} />)
    const fields = html.match(/<textarea\b[^>]*>/g) ?? []
    expect(fields).toHaveLength(1)
    expect(fields[0]).toContain('name="word"')
    expect(fields[0]).toMatch(/maxLength="100"/i)
  })
})
