import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import KurameRig from './KurameRig.tsx'

describe('くらめちゃんの立ち絵（KurameRig）', () => {
  // テスト（と、サーバーで作る HTML）では、動く立ち絵を読まない。止まった立ち絵の img だけが出る（場所と大きさは、これが決める）
  const html = renderToString(<KurameRig className="x" alt="案内役のキャラクター" width={112} height={158} />)

  it('止まった立ち絵（design/guide-full.png）の img だけが出て、読み上げは alt', () => {
    expect(html.match(/<img\b/g)).toHaveLength(1)
    expect(html).toMatch(/<img[^>]*guide-full\.png[^>]*alt="案内役のキャラクター"/)
    expect(html).toContain('width="112"')
    expect(html).toContain('height="158"')
  })

  it('canvas は出ない（動く立ち絵は、ブラウザで描けた後に重なる）。動く立ち絵の絵は、読み込まない', () => {
    expect(html).not.toContain('<canvas')
    expect(html).not.toContain('guide-rig')
  })

  it('呼んだ側の class が、箱に付く', () => {
    expect(html).toMatch(/<div class="[^"]*\bx\b[^"]*"/)
  })
})
