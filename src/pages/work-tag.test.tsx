import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import WorkTag, { workingLabel } from './WorkTag.tsx'

// 決まり「取り組む」: 「取り組む」ボタンか、「◯◯さん取り組み中」の札。

const noop = () => {}

describe('「取り組む」の札（WorkTag）', () => {
  it('札が無い時は、「取り組む」ボタンが出る', () => {
    const html = renderToString(<WorkTag workingBy={null} onStart={noop} onStop={noop} />)
    expect(html).toMatch(/data-part="work-start"[^>]*>取り組む<\/button>/)
    expect(html).not.toContain('取り組み中')
  })

  it('取り組み中は、「◯◯さん取り組み中」の札が出て、「取り組む」ボタンは出ない', () => {
    const html = renderToString(<WorkTag workingBy="りんご" onStart={noop} onStop={noop} />)
    expect(html).toContain('りんごさん取り組み中')
    expect(html).not.toContain('data-part="work-start"')
    // 「取り組みをやめる」は、札を押すまで出ない
    expect(html).not.toContain('取り組みをやめる')
    expect(workingLabel('A')).toBe('Aさん取り組み中')
  })

  it('名前の中の記号は、文字として出る（HTML として読まない）', () => {
    const html = renderToString(<WorkTag workingBy="<b>x</b>" onStart={noop} onStop={noop} />)
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;さん取り組み中')
  })
})
