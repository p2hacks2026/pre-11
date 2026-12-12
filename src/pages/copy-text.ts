import type { Idea, Suggestion } from '../../shared/suggestions.ts'

// 決まり「くらめちゃんの提案」「くらめちゃんに相談」: 「コピー」で、クリップボードに入れる文字を作る。
// 出ている物の全部を、番号を付けて、空の行で区切って並べる（貼った先で読める形）。計算だけなので、テストで確かめられる。

/** 提案の全部（題、文、基にした考え方。気づきに触れた提案は、その気づきの番号も） */
export function suggestionsText(suggestions: Suggestion[]): string {
  return suggestions
    .map((suggestion, at) => {
      const lines = [`${at + 1}. ${suggestion.title}`, suggestion.body, `基にした考え方: ${suggestion.basis}`]
      if (suggestion.noticeNumber !== null) lines.push(`気づき ${suggestion.noticeNumber} について`)
      return lines.join('\n')
    })
    .join('\n\n')
}

/** 相談の案の全部（題と文） */
export function ideasText(ideas: Idea[]): string {
  return ideas.map((idea, at) => `${at + 1}. ${idea.title}\n${idea.body}`).join('\n\n')
}
