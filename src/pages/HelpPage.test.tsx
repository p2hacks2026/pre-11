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
    for (const button of ['新しく始める', '途中の場を開く', '前に入った場のビル', 'Kotlin を選ぶ', 'Processing を選ぶ', '場を作る', '気づきを追加', '電球とカード', '電球と線の切り替え', 'タブと「＋」', '変更の履歴', 'AI に渡す', 'たしかに', '返信', '描く', 'ほか N 件の返信を表示', '取り組む', '取り下げる', '相談', '電球にする', '解決', '灯った明かりの数', '名前を変更']) {
      // 説明の項目の名前として出る（ほかの文の中に出ているだけでは、通さない）
      expect(html, button).toMatch(new RegExp(`data-part="explanation"[^>]*>(?:(?!</dt>).)*>${button}<`))
    }
    expect(html.match(/操作を GIF で見る/g)).toHaveLength(2)
    expect(count('explanation')).toBeGreaterThanOrEqual(10)
  })

  it('今の画面に無いボタン（7 版より前の「!」を足す・答えとして置く・直す!）の説明は、出ない', () => {
    for (const text of ['「!」を足す', '答えを描く', '答えとして置く', '直す!', '気づきの詳細']) {
      expect(html, text).not.toContain(text)
    }
  })

  it('この道具の一行の説明が、はじめの画面と同じ文で出る', () => {
    expect(html).toContain('電球を置いて、気づいたことを伝え合う')
  })

  it('くらめちゃんの名前と、提案を聞く時に送る物が書いてある', () => {
    expect(html).toContain('くらめちゃんだよ')
    expect(html).toContain('画面と、気づきの一言（返信も）を、AI（Claude）に送るよ。名前は送らないよ')
  })

  it('説明は、くらめちゃんが話している口調で、です・ます調ではない（決まり「案内役」）', () => {
    const explanations = (html.match(/data-part="explanation"[\s\S]*?<\/dd>/g) ?? []).map((one) => one.replace(/<[^>]*>/g, ''))
    expect(explanations.length).toBeGreaterThanOrEqual(10)
    for (const text of explanations) {
      expect(text, text).not.toMatch(/(です|ます|ません|ください|でした|ました)(。|、|$)/)
      expect(text, text).toMatch(/よ。|ね。|だよ/)
    }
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
