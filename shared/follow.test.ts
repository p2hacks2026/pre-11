import { describe, expect, it } from 'vitest'
import { type Move, anchorPart, composeMoves, followNotice, invertMove, moveLines, stay } from './follow.ts'
import { type Layout, type Part, MAX_PARTS, checkLayout } from './layout.ts'
import type { Line, Point } from './notices.ts'

// 決まり「気づきが付いてくる」の計算の、計器の確かめ。
// 条件（結び付け方、同じ部品の決め方、動かし方）は、follow.ts の頭に、結果を見る前に決めて書いた物。

/** 種を決めた乱数（mulberry32）。同じ種なら、毎回同じ並びになる */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const between = (random: () => number, low: number, high: number) => low + (high - low) * random()

/**
 * 部品が重ならないように、升目に並べた地図。部品の文字は、どれも違う。
 * 升目1つは 120 × 80 px。部品は、升目の中に、余白を残して置く
 */
function gridLayout(random: () => number, width: number, columns: number, rows: number): Layout {
  const parts: Part[] = []
  const tags = ['button', 'a', 'p', 'img', 'span']
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const w = between(random, 30, 80)
      const h = between(random, 20, 50)
      parts.push({
        tag: tags[(row * columns + column) % tags.length],
        text: `部品 ${row}-${column}`,
        x: column * 120 + between(random, 10, 110 - w),
        y: row * 80 + between(random, 10, 70 - h),
        w,
        h,
      })
    }
  }
  return { width, height: rows * 80 + 40, parts }
}

/** 部品を囲む丸（px で作り、割合にして返す）。丸は、部品の少し外を通る */
function circleAround(part: Part, layout: Layout, random: () => number): Line[] {
  const cx = part.x + part.w / 2
  const cy = part.y + part.h / 2
  const rx = part.w / 2 + between(random, 2, 8)
  const ry = part.h / 2 + between(random, 2, 8)
  const points: Point[] = []
  for (let step = 0; step <= 24; step++) {
    const angle = (step / 24) * Math.PI * 2
    points.push([((cx + rx * Math.cos(angle)) / layout.width) * 100, ((cy + ry * Math.sin(angle)) / layout.height) * 100])
  }
  return [{ color: '#e53935', width: 2, points }]
}

/** 部品の上に引いた、短い線（下線のような物） */
function strokeOn(part: Part, layout: Layout, random: () => number): Line[] {
  const y = part.y + part.h * between(random, 0.3, 0.9)
  const left = part.x + part.w * between(random, 0, 0.3)
  const right = part.x + part.w * between(random, 0.7, 1)
  return [
    {
      color: '#1e88e5',
      width: 5,
      points: [
        [(left / layout.width) * 100, (y / layout.height) * 100],
        [(right / layout.width) * 100, (y / layout.height) * 100],
      ],
    },
  ]
}

/** 割合の線を、地図の px の点に直す */
const toPixels = (lines: Line[], layout: Layout): Point[] =>
  lines.flatMap((line) => line.points.map(([x, y]): Point => [(x * layout.width) / 100, (y * layout.height) / 100]))

/** 部品を1つずつ、決めた分だけ動かした地図。並びの順も、混ぜる */
function movedLayout(random: () => number, layout: Layout, width: number): { next: Layout; moves: Map<string, Point> } {
  const moves = new Map<string, Point>()
  const parts = layout.parts.map((part) => {
    const delta: Point = [Math.round(between(random, -200, 200)), Math.round(between(random, -300, 300))]
    moves.set(part.text, delta)
    return { ...part, x: part.x + delta[0], y: part.y + delta[1] }
  })
  // 混ぜる（Fisher–Yates）
  for (let index = parts.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    ;[parts[index], parts[other]] = [parts[other], parts[index]]
  }
  return { next: { width, height: layout.height + Math.round(between(random, -100, 400)), parts }, moves }
}

const html = (layout: Layout | null) => ({ kind: 'html', layout })

describe('答えの分かっている試験（部品を決めた分だけ動かした地図、数百通り）', () => {
  const trials = 400

  it('線は、結び付いた部品が動いた分だけ、形を変えずに動く', () => {
    const random = randomFrom(20261210)
    for (let trial = 0; trial < trials; trial++) {
      const width = trial % 5 === 0 ? 1280 : 375
      const prev = gridLayout(random, width, width === 375 ? 3 : 10, 4 + Math.floor(random() * 8))
      const target = prev.parts[Math.floor(random() * prev.parts.length)]
      const lines = trial % 2 === 0 ? circleAround(target, prev, random) : strokeOn(target, prev, random)
      // 新しい版の幅は、たいてい同じ。ときどき違う幅にする（割合の直し方も確かめる）
      const nextWidth = trial % 7 === 0 ? (width === 375 ? 1280 : 375) : width
      const { next, moves } = movedLayout(random, prev, nextWidth)

      const result = followNotice(html(prev), html(next), { lines, fixed: false })
      expect(result.followed, `試験 ${trial}`).toBe(true)
      if (!result.followed) continue
      const [dx, dy] = moves.get(target.text) as Point
      const before = toPixels(lines, prev)
      const after = toPixels(moveLines(lines, result.move), next)
      after.forEach(([x, y], index) => {
        expect(x, `試験 ${trial} の点 ${index} の x`).toBeCloseTo(before[index][0] + dx, 6)
        expect(y, `試験 ${trial} の点 ${index} の y`).toBeCloseTo(before[index][1] + dy, 6)
      })
    }
  })

  it('結び付いた部品を消した地図では、必ず、前と同じ割合の所に出る', () => {
    const random = randomFrom(4242)
    for (let trial = 0; trial < trials; trial++) {
      const prev = gridLayout(random, 375, 3, 3 + Math.floor(random() * 10))
      const target = prev.parts[Math.floor(random() * prev.parts.length)]
      const lines = trial % 2 === 0 ? circleAround(target, prev, random) : strokeOn(target, prev, random)
      const { next } = movedLayout(random, prev, 375)
      const removed = { ...next, parts: next.parts.filter((part) => part.text !== target.text) }
      expect(followNotice(html(prev), html(removed), { lines, fixed: false }), `試験 ${trial}`).toEqual({ followed: true, move: stay })
    }
  })

  it('部品の文字が変わった時も、別の部品なので、動かさず、前と同じ割合の所に出る', () => {
    const random = randomFrom(7)
    for (let trial = 0; trial < 50; trial++) {
      const prev = gridLayout(random, 375, 3, 5)
      const target = prev.parts[Math.floor(random() * prev.parts.length)]
      const next = { ...prev, parts: prev.parts.map((part) => (part === target ? { ...part, text: `${part.text}（直した）` } : part)) }
      expect(followNotice(html(prev), html(next), { lines: circleAround(target, prev, random), fixed: false })).toEqual({ followed: true, move: stay })
    }
  })
})

describe('罠の試験（同じ種類・同じ文字の部品が並ぶ所）', () => {
  // リストの行ごとに「削除」ボタンがある画面。2行目のボタンを丸で囲んで気づきを置く。
  // 新しい版で、上に1行足すと、行が1つずつ下にずれる。仮の答え（元の場所にいちばん近い物）では、
  // 気づきは、元の場所に来た、隣の行（前の版の1行目）のボタンに付く。
  // これは、仕様の仮の答えどおりの動き。直さずに、限界として、ここに残す。
  const row = (index: number, top: number): Part[] => [
    { tag: 'p', text: `項目 ${index}`, x: 16, y: top + 12, w: 200, h: 24 },
    { tag: 'button', text: '削除', x: 280, y: top + 8, w: 64, h: 32 },
  ]
  const prev: Layout = { width: 375, height: 300, parts: [0, 1, 2, 3].flatMap((index) => row(index, index * 48)) }
  // 上に「項目 新」の行を足した版。前の行は、全部 48 px 下へ
  const next: Layout = { width: 375, height: 348, parts: [row(-1, 0), ...[0, 1, 2, 3].map((index) => row(index, (index + 1) * 48))].flat() }

  it('2行目の「削除」に置いた気づきは、元の場所に来た、隣の行の「削除」に付く（動かない）', () => {
    const target = prev.parts[3] // 項目 1 の行の「削除」
    expect(target).toMatchObject({ tag: 'button', text: '削除', y: 56 })
    const lines = circleAround(target, prev, randomFrom(1))
    const result = followNotice(html(prev), html(next), { lines, fixed: false })
    expect(result.followed).toBe(true)
    if (!result.followed) return
    const before = toPixels(lines, prev)
    const after = toPixels(moveLines(lines, result.move), next)
    // 本当の「項目 1」の行の「削除」は、48 px 下へ動いたが、線は、元の高さのまま（隣の行の「削除」の所）に出る
    after.forEach(([x, y], index) => {
      expect(x).toBeCloseTo(before[index][0], 6)
      expect(y).toBeCloseTo(before[index][1], 6)
    })
  })
})

describe('仮の答えの、ほかの分かれ道', () => {
  const layout: Layout = {
    width: 375,
    height: 800,
    parts: [
      { tag: 'button', text: '送る', x: 100, y: 100, w: 80, h: 40 },
      { tag: 'span', text: '送る', x: 110, y: 110, w: 30, h: 20 },
      { tag: 'p', text: '説明', x: 20, y: 400, w: 300, h: 60 },
    ],
  }
  const pct = (x: number, y: number): Point => [(x / 375) * 100, (y / 800) * 100]
  const lineAt = (...points: Point[]): Line[] => [{ color: '#e53935', width: 2, points }]

  it('「直す!」が付いた気づきは、付いてこない', () => {
    expect(followNotice(html(layout), html(layout), { lines: lineAt(pct(120, 120), pct(130, 125)), fixed: true })).toEqual({ followed: false })
  })

  it('画像の版と、種類が違う時は、割合が同じ所に出る（動かさない）', () => {
    const lines = lineAt(pct(120, 120), pct(130, 125))
    for (const [a, b] of [
      ['image', 'image'],
      ['image', 'html'],
      ['html', 'image'],
    ]) {
      expect(followNotice({ kind: a, layout: a === 'html' ? layout : null }, { kind: b, layout: b === 'html' ? layout : null }, { lines, fixed: false })).toEqual({ followed: true, move: stay })
    }
  })

  it('部品が無い所（背景だけ）に描いた気づきは、割合が同じ所に出る', () => {
    const lines = lineAt(pct(300, 700), pct(340, 720))
    expect(anchorPart(layout, lines)).toBeNull()
    expect(followNotice(html(layout), html({ ...layout, height: 1200, parts: [] }), { lines, fixed: false })).toEqual({ followed: true, move: stay, anchor: null })
  })

  it('部品の地図が無い版（測れなかった版、測る前に作った版）との間は、割合が同じ所に出る', () => {
    const lines = lineAt(pct(120, 120), pct(130, 125))
    expect(followNotice(html(null), html(layout), { lines, fixed: false })).toEqual({ followed: true, move: stay })
    expect(followNotice(html(layout), html(null), { lines, fixed: false })).toEqual({ followed: true, move: stay })
  })

  it('入れ子の部品では、内側（面積が小さい方）に結び付く', () => {
    expect(anchorPart(layout, lineAt(pct(115, 115), pct(135, 125)))).toBe(layout.parts[1])
  })

  it('真ん中が部品の外の時は、四角と重なる部品のうち、真ん中にいちばん近い物', () => {
    // 「説明」の下の方から、さらに下へ引いた線。四角の真ん中は「説明」の外だが、重なるのは「説明」だけ
    expect(anchorPart(layout, lineAt(pct(150, 450), pct(150, 560)))).toBe(layout.parts[2])
  })

  // 点検の指摘で足した決め（このファイルの頭）: 付いてきた気づきは、付いてきた先の部品に結び付いたまま
  it('付いてきた気づきは、次の版でも、付いてきた先の部品に結び付いたまま（線の下に増えた小さい部品に替わらない）', () => {
    const button = { tag: 'button', text: '申し込む', x: 100, y: 100, w: 120, h: 40 }
    const v1: Layout = { width: 375, height: 800, parts: [button] }
    // 版2: ボタンが 200px 下へ動き、ボタンの上に、小さい印（span）が増えた
    const v2: Layout = { width: 375, height: 800, parts: [{ ...button, y: 300 }, { tag: 'span', text: '新', x: 150, y: 310, w: 20, h: 20 }] }
    // 版3: 小さい印だけが消えた
    const v3: Layout = { width: 375, height: 800, parts: [{ ...button, y: 300 }] }
    const lines = lineAt(pct(95, 95), pct(225, 145))
    const first = followNotice(html(v1), html(v2), { lines, fixed: false })
    expect(first).toMatchObject({ followed: true, anchor: v2.parts[0] })
    if (!first.followed) return
    const onV2 = moveLines(lines, first.move)
    // 線から決め直すと、小さい印に結び付く（だから、決め直さない）
    expect(anchorPart(v2, onV2)).toBe(v2.parts[1])
    const second = followNotice(html(v2), html(v3), { lines: onV2, fixed: false, anchor: first.anchor })
    expect(second).toEqual({ followed: true, move: stay, anchor: v3.parts[0] })
  })

  it('背景だけに描いた気づきは、付いてきた先で部品と重なっても、背景だけのまま', () => {
    const lines = lineAt(pct(300, 700), pct(340, 720))
    const covered: Layout = { ...layout, parts: [...layout.parts, { tag: 'p', text: '足した文', x: 280, y: 680, w: 90, h: 60 }] }
    expect(followNotice(html(covered), html(layout), { lines, fixed: false, anchor: null })).toEqual({ followed: true, move: stay, anchor: null })
  })

  it('点がとても多い線でも、囲む四角を決められる', () => {
    const points: Point[] = Array.from({ length: 300_000 }, (_, index) => pct(110 + (index % 20), 110 + (index % 10)))
    expect(anchorPart(layout, [{ color: '#e53935', width: 2, points }])).toBe(layout.parts[1])
  })

  it('動かす形は、つなげても、逆にしても、合う', () => {
    const a: Move = { sx: 0.5, sy: 2, tx: 3, ty: -4 }
    const b: Move = { sx: 3, sy: 0.25, tx: -1, ty: 10 }
    const lines = lineAt([10, 20], [30, 40])
    expect(moveLines(lines, composeMoves(a, b))).toEqual(moveLines(moveLines(lines, a), b))
    const back = moveLines(moveLines(lines, a), invertMove(a))
    back[0].points.forEach(([x, y], index) => {
      expect(x).toBeCloseTo(lines[0].points[index][0], 9)
      expect(y).toBeCloseTo(lines[0].points[index][1], 9)
    })
  })
})

describe('部品の地図を確かめる（checkLayout）', () => {
  const part = { tag: 'button', text: '  送る \n ', x: 1, y: 2, w: 3, h: 4 }

  it('通る時は、文字をそろえ、余分な物を除く', () => {
    expect(checkLayout({ width: 375, height: 812, parts: [{ ...part, extra: 1 }], extra: 2 })).toEqual({
      width: 375,
      height: 812,
      parts: [{ tag: 'button', text: '送る', x: 1, y: 2, w: 3, h: 4 }],
    })
  })

  it('形・数・大きさが決めた外の物は、通さない', () => {
    const bad: unknown[] = [
      null,
      'x',
      { width: 0, height: 812, parts: [] },
      { width: 375, height: -1, parts: [] },
      { width: 375, height: 812 },
      { width: 375, height: 812, parts: [null] },
      { width: 375, height: 812, parts: [{ ...part, tag: 'Button' }] },
      { width: 375, height: 812, parts: [{ ...part, tag: '<script>' }] },
      { width: 375, height: 812, parts: [{ ...part, text: 5 }] },
      { width: 375, height: 812, parts: [{ ...part, text: 'あ'.repeat(201) }] },
      { width: 375, height: 812, parts: [{ ...part, x: Number.NaN }] },
      { width: 375, height: 812, parts: [{ ...part, w: -1 }] },
      { width: 375, height: 812, parts: [{ ...part, y: 1e9 }] },
      { width: 375, height: 812, parts: Array.from({ length: MAX_PARTS + 1 }, () => part) },
    ]
    for (const value of bad) expect(checkLayout(value), JSON.stringify(value)?.slice(0, 80)).toBeNull()
  })
})
