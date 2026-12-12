import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CardTools from './CardTools.tsx'

// 決まり「気づきのカード」: 帯の下の段は、「ひろげる」を押した時だけ出る（しまっている間も、中身は残して隠す）
describe('カードのボタンの帯', () => {
  const html = (moreOpen: boolean) => renderToString(<CardTools className="x" top={<i>上</i>} more={<i>ひろげる</i>} bottom={<i>下</i>} moreOpen={moreOpen} />)

  it('しまっている時は、下の段を隠す。出す時は、隠さない', () => {
    expect(html(false)).toMatch(/data-part="card-tools-bottom" hidden=""/)
    expect(html(true)).not.toMatch(/data-part="card-tools-bottom" hidden/)
  })

  it('上の段に、上のボタンと「ひろげる」が並ぶ', () => {
    expect(html(false)).toMatch(/data-part="card-tools-top"[^>]*><i>上<\/i><i>ひろげる<\/i>/)
  })
})
