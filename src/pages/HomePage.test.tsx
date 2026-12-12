import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'

const html = renderToString(
  <StaticRouter location="/">
    <App />
  </StaticRouter>,
)
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「はじめ」', () => {
  it('仕様書の表の「見える物」（「新しく始める」、合言葉の欄、「途中の場を開く」、「使い方」）が出る', () => {
    for (const text of ['新しく始める', '合言葉', '途中の場を開く', '使い方']) {
      expect(html, text).toContain(text)
    }
    for (const part of ['start-new', 'passphrase', 'open-place', 'help']) {
      expect(count(part), part).toBe(1)
    }
    expect(html).toMatch(/<button[^>]*>途中の場を開く<\/button>/)
  })

  it('道具の名前と一行の説明が、ボタンより上に出る', () => {
    expect(html).toMatch(/<h1[^>]*data-part="app-name"[^>]*>.*alt="くらメモ！".*<\/h1>/)
    // 文は、折る所で分けてある。タグを外して、仕様書の言葉のとおりに続いている事を確かめる
    const paragraph = html.match(/<p[^>]*data-part="tagline"[^>]*>.*?<\/p>/)?.[0] ?? ''
    expect(paragraph.replace(/<[^>]*>/g, '')).toBe('電球を置いて、気づいたことを伝え合う')
    const tagline = html.indexOf('data-part="tagline"')
    expect(tagline).toBeGreaterThan(html.indexOf('</h1>'))
    expect(tagline).toBeLessThan(html.indexOf('data-part="start-new"'))
    expect(count('app-name')).toBe(1)
  })

  it('「新しく始める」を押すと、新しく始めるへ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/new"[^>]*>新しく始める<\/a>/)
  })

  it('「使い方」を押すと、使い方へ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/help"[^>]*>使い方<\/a>/)
  })

  it('覚えた場が無い時は、ビルも箱も出ない。流れ星と、くらめちゃんの絵だけが出る（ひと言は出ない）', () => {
    // 行き先は、新しく始めると使い方の2つだけ（場へのリンクは無い）
    const links = html.match(/<a\b[^>]*href="[^"]*"/g) ?? []
    expect(links).toHaveLength(2)
    expect(html).not.toMatch(/href="\/review/)
    expect(html).not.toMatch(/<(ul|ol|table)\b/)
    expect(html).not.toContain('data-part="recent-building"')
    expect(html).not.toContain('data-part="place-box"')
    expect(html).not.toContain('ビルから参加中の')
    expect(html).toContain('data-part="home-guide"')
    expect(count('shooting-star')).toBeGreaterThan(3)
    // 入れられる欄は、合言葉の1つだけ
    const inputs = html.match(/<input\b[^>]*>/g) ?? []
    expect(inputs).toHaveLength(1)
    expect(inputs[0]).toContain('name="passphrase"')
  })

  it('流れ星は、読み上げる道具に伝えず、押せない', () => {
    const sky = html.match(/<div[^>]*data-part="sky"[^>]*>/)?.[0] ?? ''
    expect(sky).toContain('aria-hidden="true"')
    expect(sky).not.toContain('tabindex')
  })

  it('ほかの画面で端に出るくらめちゃんの顔は、出ない', () => {
    expect(html).not.toContain('kurame-bubble')
    expect(html).not.toContain('guide-face')
  })
})
