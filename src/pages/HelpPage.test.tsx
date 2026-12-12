import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import App from '../App.tsx'

const html = renderToString(
  <StaticRouter location="/help">
    <App />
  </StaticRouter>,
)
const count = (part: string) => html.split(`data-part="${part}"`).length - 1

describe('画面「使い方」', () => {
  // design/guide-full.png が無い時は、HelpPage.tsx の import で、ビルドが落ちる
  it('案内役のキャラクターが出る（絵は立ち絵 design/guide-full.png を読む）', () => {
    expect(count('guide')).toBe(1)
    expect(html).toMatch(/<img[^>]*guide-full\.png[^>]*alt="案内役のキャラクター"/)
  })

  it('ボタンごとの使い方の説明が出る', () => {
    expect(count('explanations')).toBe(1)
    for (const button of ['新しく始める', '途中の場を開く', '場を作る', '気づきを追加', '電球とカード', '変更の履歴', '「!」を足す', '答えとして置く', '直す!']) {
      expect(html, button).toContain(button)
    }
    expect(count('explanation')).toBeGreaterThanOrEqual(10)
  })

  it('クラメちゃんの名前と、提案を聞く時に送る物が書いてある', () => {
    expect(html).toContain('クラメちゃんです')
    expect(html).toContain('画面と、気づきの一言（返信も）を、AI（Claude）に送ります。名前は送りません')
  })

  it('「閉じる」を押すと、はじめへ移る', () => {
    expect(html).toMatch(/<a[^>]*href="\/"[^>]*>閉じる<\/a>/)
  })

  it('作らないものの操作（置いた物を消す、前の版に戻す、「?」の印）の説明は、出ない', () => {
    for (const text of ['?', '？', '前の版に戻す', '削除', '気づきを消す', '答えを消す', '一言を消す', '版を消す']) {
      expect(html, text).not.toContain(text)
    }
  })
})
