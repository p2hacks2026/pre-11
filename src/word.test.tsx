import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import DraftCard from './pages/DraftCard.tsx'
import { wordMaxLength } from './word.ts'

// 一言の欄（name="word"）の input を、画面から取り出す
const wordInput = (path: string) => {
  const html = renderToString(
    <StaticRouter location={path}>
      <App />
    </StaticRouter>,
  )
  // 気づきの詳細は、レビューの場の上に重ねて出るので、重ねた物の中だけを見る
  const shown = path.includes('/detail/') ? html.slice(html.indexOf('data-part="detail-backdrop"')) : html
  const inputs = (shown.match(/<input\b[^>]*>/g) ?? []).filter((tag) => tag.includes('name="word"'))
  expect(inputs, path).toHaveLength(1)
  return inputs[0]
}

// 気づきの詳細（6版の形。Issue #132 で作り直す）
const screens = [['気づきの詳細', '/review/abc123/detail/1']] as const

describe('決まり「一言」', () => {
  it('一言は、100文字まで', () => {
    expect(wordMaxLength).toBe(100)
  })

  it.each(screens)('%s の一言の欄は、101文字目を入力できない（100文字までは入る）', (_screen, path) => {
    expect(wordInput(path)).toMatch(/maxLength="100"/i)
  })

  it.each(screens)('%s の一言の欄は、空でもよい（入れないと進めない、にしない）', (_screen, path) => {
    expect(wordInput(path)).not.toMatch(/\brequired\b|minLength/i)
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
