import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'

const html = renderToString(
  <StaticRouter location="/name">
    <App />
  </StaticRouter>,
)
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「名前を入れる」', () => {
  it('仕様書の表の「見える物」（名前の欄、「入る」ボタン）が出る', () => {
    expect(html).toContain('名前')
    expect(html).toMatch(/<button[^>]*>入る<\/button>/)
    expect(count('name')).toBe(1)
    expect(count('enter')).toBe(1)
  })

  it('パスワードとメールアドレスの欄は、出ない', () => {
    // 入れられる欄は、名前の1つだけ
    const inputs = html.match(/<input\b[^>]*>/g) ?? []
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toContain('name="name"')
    expect(html).not.toMatch(/type="(password|email)"/)
    expect(html).not.toMatch(/パスワード|メールアドレス/)
  })
})
