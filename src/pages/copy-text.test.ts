import { describe, expect, it } from 'vitest'
import { ideasText, suggestionsText } from './copy-text.ts'

// 決まり「くらめちゃんの提案」「くらめちゃんに相談」: 「コピー」で入れる文字

describe('提案のコピーの文字', () => {
  const suggestions = [
    { title: '押せる所を大きくする', body: 'ボタンが小さいかな。もう少し大きくしてみてね。', basis: 'Apple HIG: 押せる物の大きさ', noticeNumber: 2 },
    { title: '文字の段を付ける', body: '見出しが目立たないよ。', basis: 'Material Design 3: 文字の段', noticeNumber: null },
    { title: '余白をそろえる', body: '間がばらばらだよ。', basis: 'Apple HIG: 余白', noticeNumber: null },
  ]
  const text = suggestionsText(suggestions)

  it('3つの、題・文・基にした考え方が、全部入る', () => {
    for (const one of suggestions) for (const part of [one.title, one.body, one.basis]) expect(text).toContain(part)
    expect(text.split('\n\n')).toHaveLength(3)
  })

  it('番号が付き、順に並ぶ。気づきに触れた提案だけ、気づきの番号も入る', () => {
    expect(text.indexOf('1. 押せる所を大きくする')).toBeLessThan(text.indexOf('2. 文字の段を付ける'))
    expect(text).toContain('気づき 2 について')
    expect(text.match(/について/g)).toHaveLength(1)
    expect(text).toContain('基にした考え方: Apple HIG: 押せる物の大きさ')
  })
})

describe('相談の案のコピーの文字', () => {
  it('案の、題と文が、全部入る（基にした考え方は無い）', () => {
    const text = ideasText([{ title: '大きくする', body: 'ボタンを大きくしてみてね。' }, { title: '色を変える', body: '目立つ色にするといいよ。' }])
    expect(text).toBe('1. 大きくする\nボタンを大きくしてみてね。\n\n2. 色を変える\n目立つ色にするといいよ。')
  })
})
