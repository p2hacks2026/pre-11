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

  it('名前の欄より上に、道具の名前と一行の説明が出る（はじめの画面と同じ文）', () => {
    expect(html).toMatch(/<h1[^>]*data-part="app-name"[^>]*>.*びっくりレビュー<\/h1>/)
    const paragraph = html.match(/<p[^>]*data-part="tagline"[^>]*>.*?<\/p>/)?.[0] ?? ''
    expect(paragraph.replace(/<[^>]*>/g, '')).toBe('画面に電球を置いて、気づいた所を仲間と伝え合う')
    const tagline = html.indexOf('data-part="tagline"')
    expect(tagline).toBeGreaterThan(html.indexOf('びっくりレビュー</h1>'))
    expect(tagline).toBeLessThan(html.indexOf('data-part="name"'))
    expect(count('app-name')).toBe(1)
  })

  it('名前の欄は、21文字目を入力できない', () => {
    const input = (html.match(/<input\b[^>]*>/g) ?? []).find((tag) => tag.includes('name="name"'))
    expect(input).toMatch(/maxLength="20"/i)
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
