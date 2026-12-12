import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// 提案と相談の「コピー」が、出ている物の全部を、CopyButton に渡している事（押した後の動き自体は、copy-url.test.tsx が、同じ部品で確かめている）

const seen: { text: string; part: string; label: string }[] = []
vi.mock('./CopyButton.tsx', () => ({
  default: (props: { text: string; part: string; label: string }) => {
    seen.push({ text: props.text, part: props.part, label: props.label })
    return null
  },
}))

const { KurameBubble } = await import('./Kurame.tsx')
const { ConsultPanel } = await import('./CardConsult.tsx')
const { suggestionsText, ideasText } = await import('./copy-text.ts')

describe('「コピー」に渡す文字', () => {
  it('提案の吹き出し: 出ている提案の全部（題・文・基にした考え方）', () => {
    const suggestions = [
      { title: '大きくする', body: '大きくしてみてね。', basis: 'Apple HIG: 押せる物の大きさ', noticeNumber: 1 },
      { title: '段を付ける', body: '見出しが目立たないよ。', basis: 'Material Design 3: 文字の段', noticeNumber: null },
    ]
    seen.length = 0
    renderToString(<KurameBubble talk={{ kind: 'done', suggestions }} onAsk={() => {}} onClose={() => {}} />)
    expect(seen).toHaveLength(1)
    expect(seen[0].part).toBe('kurame-copy')
    expect(seen[0].text).toBe(suggestionsText(suggestions))
    for (const word of ['大きくする', '大きくしてみてね。', 'Apple HIG: 押せる物の大きさ', '段を付ける', 'Material Design 3: 文字の段']) expect(seen[0].text).toContain(word)
  })

  it('相談の欄: 出ている案の全部（題と文）', () => {
    const ideas = [{ title: '大きくする', body: '44px にしてみてね。' }, { title: '色を変える', body: '目立つ色にするといいよ。' }]
    seen.length = 0
    renderToString(<ConsultPanel talk={{ kind: 'done', ideas }} onAsk={() => {}} onClose={() => {}} />)
    expect(seen).toHaveLength(1)
    expect(seen[0].part).toBe('card-consult-copy')
    expect(seen[0].text).toBe(ideasText(ideas))
    for (const word of ['大きくする', '44px にしてみてね。', '色を変える', '目立つ色にするといいよ。']) expect(seen[0].text).toContain(word)
  })

  it('案も提案も出ていない間は、「コピー」を置かない', () => {
    seen.length = 0
    renderToString(<KurameBubble talk={{ kind: 'thinking' }} onAsk={() => {}} onClose={() => {}} />)
    renderToString(<ConsultPanel talk={{ kind: 'idle' }} onAsk={() => {}} onClose={() => {}} />)
    expect(seen).toHaveLength(0)
  })
})
