import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'
import { CREATING_NOTE } from './NewPage.tsx'

const html = renderToString(
  <StaticRouter location="/new">
    <App />
  </StaticRouter>,
)
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「新しく始める」', () => {
  it('案内役は、立ち絵（design/guide-full.png）が出る（仮の顔 guide.png は出ない）', () => {
    expect(html).toMatch(/<img[^>]*guide-full\.png/)
    expect(html).not.toMatch(/guide\.png/)
  })

  it('「ほかのファイルを読む HTML は、崩れて出ることがあります」と出ている', () => {
    expect(html).toContain('ほかのファイルを読む HTML は、崩れて出ることがあります')
  })

  it('仕様書の表の「見える物」が出る', () => {
    for (const text of [
      '画像を選ぶ',
      'HTML を選ぶ',
      'Kotlin を選ぶ',
      'Processing を選ぶ',
      'GitHub から取り込む',
      '選んだ物の名前',
      'スマホの幅',
      'PC の幅',
      'Discord の知らせ先',
      '場を作る',
      '戻る',
    ]) {
      expect(html, text).toContain(text)
    }
    for (const part of ['choose-image', 'choose-html', 'choose-kotlin', 'choose-processing', 'choose-github', 'chosen-name', 'html-note', 'html-width', 'discord', 'create-place', 'back']) {
      expect(count(part), part).toBe(1)
    }
    expect(html.split('name="html-width"').length - 1).toBe(2)
  })

  it('「戻る」を押すと、はじめへ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>戻る<\/a>/)
  })

  it('「GitHub から取り込む」を押すと、GitHub から選ぶへ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/github"[^>]*>GitHub から取り込む<\/a>/)
  })

  it('公開した URL を入れる欄は、出ない', () => {
    // 文字や URL を入れられる欄は、Discord の知らせ先の1つだけ（選ぶだけの radio は数えない）
    const inputs = html.match(/<input\b[^>]*>/g) ?? []
    const entryFields = inputs.filter((tag) => !/\btype="(radio|checkbox|file|button|submit|hidden)"/.test(tag))
    expect(entryFields).toHaveLength(1)
    expect(entryFields[0]).toContain('name="discord"')
    expect(html).not.toMatch(/<textarea\b|contenteditable/i)
  })

  it('押した後の手応えの文は、押す前は出ない（「場を作っています…」は、作っている間だけ。1 行ぶんの高さは、失敗の文の行にある）', () => {
    expect(html).not.toContain(CREATING_NOTE)
    expect(html).toMatch(/<p\b[^>]*role="alert"[^>]*data-part="message"[^>]*><\/p>/)
    expect(html).toMatch(/<p\b[^>]*role="status"[^>]*data-part="creating-note"[^>]*><\/p>/)
  })
})
