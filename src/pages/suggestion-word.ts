import { wordMaxLength } from '../word.ts'

// 決まり「くらめちゃんの提案」の「電球にする」。一言の欄に入れるのは、提案の題だけ（2〜3文は入れない）。
// 一言の長さの上限（決まり「一言」）を超える分は、入らない。

/** 提案の題から、一言の欄に入れる文字 */
export function wordFromSuggestion(title: string): string {
  return Array.from(title.trim()).slice(0, wordMaxLength).join('')
}
