import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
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

const screens = [
  ['レビューの場', '/review/abc123'],
  ['気づきの詳細', '/review/abc123/detail/1'],
] as const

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
})
