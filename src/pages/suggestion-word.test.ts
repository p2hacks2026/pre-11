import { describe, expect, it } from 'vitest'
import { wordMaxLength } from '../word.ts'
import { wordFromSuggestion } from './suggestion-word.ts'

// 決まり「くらめちゃんの提案」の「電球にする」: 一言の欄に入る文字

describe('提案の題から、一言にする文字', () => {
  it('題だけが入る（前後の空白は除く）', () => {
    expect(wordFromSuggestion('押せる所を大きくする')).toBe('押せる所を大きくする')
    expect(wordFromSuggestion('  見出しに段を付ける \n')).toBe('見出しに段を付ける')
  })

  it('一言の上限（100文字）を超える分は入らない', () => {
    expect(wordMaxLength).toBe(100)
    const long = 'あ'.repeat(150)
    expect(Array.from(wordFromSuggestion(long))).toHaveLength(100)
    expect(wordFromSuggestion('い'.repeat(100))).toBe('い'.repeat(100))
  })

  it('絵文字のような2つ分の文字を、途中で割らない', () => {
    const text = '💡'.repeat(101)
    const word = wordFromSuggestion(text)
    expect(Array.from(word)).toHaveLength(100)
    expect(word.endsWith('💡')).toBe(true)
  })
})
