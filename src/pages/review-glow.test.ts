import { describe, expect, it } from 'vitest'
import { type MeasuredVersion, curve, glowLines } from './review-glow.ts'

// 決まり「光る線」
const screen = { left: 200, top: 100, right: 600, bottom: 400 }
const version = (more: Partial<MeasuredVersion> = {}): MeasuredVersion => ({ screen, marks: [], cards: [], ...more })

describe('光る線', () => {
  it('同じ気づきの印とカードを、カードの縁から印まで、線でつなぐ。明かりが消えている気づきは、光らない線（AT-1）', () => {
    const lines = glowLines([
      version({
        marks: [{ notice: 1, lit: false, at: [300, 200] }],
        cards: [{ notice: 1, lit: false, side: 'left', box: { left: 10, top: 100, right: 190, bottom: 200 } }],
      }),
    ])
    expect(lines).toEqual([{ key: 'card-0-1', kind: 'card', lit: false, d: curve([190, 126], [300, 200]) }])
  })

  it('右のカードは、左の縁からつなぐ。明かりが点いた気づきは、光る線（AT-2）', () => {
    const [line] = glowLines([
      version({
        marks: [{ notice: 2, lit: true, at: [550, 150] }],
        cards: [{ notice: 2, lit: true, side: 'right', box: { left: 610, top: 100, right: 790, bottom: 200 } }],
      }),
    ])
    expect(line).toMatchObject({ kind: 'card', lit: true, d: curve([610, 126], [550, 150]) })
  })

  it('低いカードは、真ん中の高さからつなぐ', () => {
    const [line] = glowLines([
      version({
        marks: [{ notice: 1, lit: false, at: [300, 200] }],
        cards: [{ notice: 1, lit: false, side: 'left', box: { left: 10, top: 100, right: 190, bottom: 140 } }],
      }),
    ])
    expect(line.d).toBe(curve([190, 120], [300, 200]))
  })

  it('印が画面の枠の外（HTML を送って見えない所）にある時は、線の端を枠の縁に寄せる（AT-5）', () => {
    const [line] = glowLines([
      version({
        marks: [{ notice: 1, lit: false, at: [300, 900] }],
        cards: [{ notice: 1, lit: false, side: 'left', box: { left: 10, top: 100, right: 190, bottom: 200 } }],
      }),
    ])
    expect(line.d).toBe(curve([190, 126], [300, 400]))
  })

  it('印の無いカードと、カードの無い印は、つながない', () => {
    expect(
      glowLines([
        version({
          marks: [{ notice: 1, lit: false, at: [300, 200] }],
          cards: [{ notice: 2, lit: false, side: 'left', box: { left: 10, top: 100, right: 190, bottom: 200 } }],
        }),
      ]),
    ).toEqual([])
  })

  it('明かりが点いた気づきが付いてきた時は、前の版の印から新しい版の印へ、光る線をつなぐ（AT-3）', () => {
    const old = version({ screen: { left: 0, top: 100, right: 200, bottom: 250 }, marks: [{ notice: 1, lit: true, at: [50, 150] }, { notice: 2, lit: false, at: [80, 180] }] })
    const latest = version({ marks: [{ notice: 1, lit: true, at: [300, 200] }, { notice: 2, lit: false, at: [350, 260] }] })
    const follows = glowLines([old, latest]).filter((line) => line.kind === 'follow')
    expect(follows).toEqual([{ key: 'follow-1-1', kind: 'follow', lit: true, d: curve([50, 150], [300, 200]) }])
  })

  it('3つの版に出ている時は、隣り合う版ごとにつなぐ', () => {
    const at = (x: number) => version({ marks: [{ notice: 1, lit: true, at: [x, 200] }] })
    expect(glowLines([at(250), at(300), at(350)]).map((line) => line.key)).toEqual(['follow-1-1', 'follow-1-2'])
  })

  it('光る線は、光らない線の後に並ぶ（上に重なる）', () => {
    const lines = glowLines([
      version({
        marks: [
          { notice: 1, lit: true, at: [300, 200] },
          { notice: 2, lit: false, at: [320, 220] },
        ],
        cards: [
          { notice: 1, lit: true, side: 'left', box: { left: 10, top: 100, right: 190, bottom: 200 } },
          { notice: 2, lit: false, side: 'left', box: { left: 10, top: 210, right: 190, bottom: 300 } },
        ],
      }),
    ])
    expect(lines.map((line) => line.lit)).toEqual([false, true])
  })
})
