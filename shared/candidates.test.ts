import { describe, expect, test } from 'vitest'
import { type CandidateNotice, type CandidateVersion, type Pixels, MAX_PIXELS, candidateNumbers, compareVersions, judgeCandidates, partAt, workingSize } from './candidates.ts'
import type { Layout, Part } from './layout.ts'

// ---------------------------------------------------------------- 画像の版の見本

/** 種を決めた乱数（mulberry32） */
function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Rgb = [number, number, number]
const WHITE: Rgb = [255, 255, 255]
const PAPER: Rgb = [0xef, 0xe9, 0xdc]
const MAIN: Rgb = [0x62, 0x68, 0xce]
const NIGHT: Rgb = [0x34, 0x38, 0x57]
const LIGHT: Rgb = [0xff, 0xe9, 0x33]
const INK: Rgb = [40, 40, 40]

const W = 360
const H = 640
/** カード i の四角（画面の見本は、頭の帯と、カード5枚） */
const card = (i: number) => ({ x: 16, y: 80 + i * 110, w: 328, h: 90 })
/** カード i の真ん中の、割合の点 */
const cardCenter = (i: number): [number, number] => {
  const c = card(i)
  return [((c.x + c.w / 2) / W) * 100, ((c.y + c.h / 2) / H) * 100]
}

/** 画面の見本を描く。fills はカードごとの地の色。band は、上に足す帯の高さ（全体が下へずれる） */
function screen({ fills = {}, band = 0 }: { fills?: Record<number, Rgb>; band?: number } = {}): Pixels {
  const page = new Uint8ClampedArray(W * H * 4)
  const put = (x: number, y: number, [r, g, b]: Rgb) => {
    const p = (y * W + x) * 4
    page[p] = r
    page[p + 1] = g
    page[p + 2] = b
    page[p + 3] = 255
  }
  const rect = (x0: number, y0: number, w: number, h: number, color: Rgb) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, color)
  }
  // 字のような点の並び（行ごとに、ばらばらの長さの「語」）
  const text = (x0: number, y0: number, w: number, rows: number, color: Rgb, seed: number) => {
    const r = random(seed)
    for (let row = 0; row < rows; row++) {
      let x = x0
      const y = y0 + row * 16
      while (x < x0 + w - 8) {
        const word = 4 + Math.floor(r() * 6)
        for (let k = 0; k < word && x < x0 + w; k++, x += 7) {
          for (let dy = 0; dy < 10; dy++) for (let dx = 0; dx < 5; dx++) if (r() < 0.55) put(x + dx, y + dy, color)
        }
        x += 9
      }
    }
  }
  rect(0, 0, W, H, WHITE)
  rect(0, 0, W, 56, MAIN)
  text(16, 20, 200, 1, WHITE, 1)
  for (let i = 0; i < 5; i++) {
    const c = card(i)
    rect(c.x, c.y, c.w, c.h, fills[i] ?? PAPER)
    text(c.x + 12, c.y + 14, c.w - 24, 4, INK, 10 + i)
  }
  if (band === 0) return { width: W, height: H, data: page }
  // 上に帯を足し、全体を下へずらす（下の端は切れる）
  const out = new Uint8ClampedArray(W * H * 4)
  const bandPage = new Uint8ClampedArray(W * band * 4)
  for (let i = 0; i < W * band; i++) bandPage.set([...NIGHT, 255], i * 4)
  out.set(bandPage, 0)
  out.set(page.subarray(0, W * (H - band) * 4), W * band * 4)
  return { width: W, height: H, data: out }
}

/** 縦と横を k 倍にした画像（画素を k×k に並べる） */
function enlarge(pixels: Pixels, k: number): Pixels {
  const { width, height, data } = pixels
  const out = new Uint8ClampedArray(width * k * height * k * 4)
  for (let y = 0; y < height * k; y++) {
    for (let x = 0; x < width * k; x++) {
      const s = ((Math.floor(y / k) * width) + Math.floor(x / k)) * 4
      out.set([data[s], data[s + 1], data[s + 2], data[s + 3]], (y * width * k + x) * 4)
    }
  }
  return { width: width * k, height: height * k, data: out }
}

const image = (pixels: Pixels): CandidateVersion => ({ kind: 'image', pixels })
const notice = (number: number, point: [number, number]): CandidateNotice => ({ number, point })

// 気づき 1 はカード 1、2 はカード 3、3 はカード 4 の真ん中。4 は頭の帯、5 はカード 2 と 3 の間の白い所（どのカードからも 10 画素）
const NOTICES = [notice(1, cardCenter(1)), notice(2, cardCenter(3)), notice(3, cardCenter(4)), notice(4, [80, 4]), notice(5, [50, ((80 + 3 * 110 - 10) / H) * 100])]

describe('画像の版（決まり「解決の候補」）', () => {
  test('確かめる項目: 電球の下の四角の色だけを変えた → その気づきが選ばれている', () => {
    const result = judgeCandidates(image(screen()), image(screen({ fills: { 1: LIGHT } })), NOTICES)
    expect(result.find((j) => j.number === 1)).toEqual({ number: 1, verdict: 'changed', reason: 'near_change' })
    expect(candidateNumbers(image(screen()), image(screen({ fills: { 1: LIGHT } })), NOTICES)).toEqual([1])
  })

  test('確かめる項目: 電球から離れた所だけを変えた → その気づきは選ばれていない', () => {
    // カード 4 だけを変える。気づき 1（カード 1）は選ばれず、カード 4 の上の気づき 3 だけが選ばれる
    const result = judgeCandidates(image(screen()), image(screen({ fills: { 4: LIGHT } })), NOTICES)
    expect(result.find((j) => j.number === 1)).toEqual({ number: 1, verdict: 'unchanged', reason: 'far' })
    expect(candidateNumbers(image(screen()), image(screen({ fills: { 4: LIGHT } })), NOTICES)).toEqual([3])
  })

  test('確かめる項目: 上に帯を足して、全体が下へずれただけ → どの気づきも選ばれていない', () => {
    const result = judgeCandidates(image(screen()), image(screen({ band: 40 })), NOTICES)
    expect(result.filter((j) => j.verdict === 'changed')).toEqual([])
    // 頭の帯とカードの上の気づきは、ずれを測って「変わっていない」と決まる
    expect(result.find((j) => j.number === 1)?.verdict).toBe('unchanged')
    expect(result.find((j) => j.number === 4)?.verdict).toBe('unchanged')
  })

  test('帯でずれ、電球の下の四角の色も変えた → ずれを戻して、その気づきだけが選ばれる', () => {
    const before = screen()
    const after = screen({ band: 40, fills: { 1: LIGHT } })
    expect(candidateNumbers(image(before), image(after), NOTICES)).toEqual([1])
  })

  test('帯で、画面の下へ押し出された所の気づきは、ずれを測れなかった所として選ばれない', () => {
    // 前の画面のいちばん下の 40 画素は、後の画面に無い
    const bottom = notice(9, [50, 99.5])
    expect(judgeCandidates(image(screen()), image(screen({ band: 40 })), [bottom])).toEqual([{ number: 9, verdict: 'unsure', reason: 'unseen' }])
  })

  test('同じ画像 → どの気づきも選ばれない', () => {
    expect(candidateNumbers(image(screen()), image(screen()), NOTICES)).toEqual([])
  })

  test('縦と横が2倍の、同じ絵の画像 → 同じ大きさに縮めて比べ、選ばれない。色を変えた所は選ばれる', () => {
    expect(candidateNumbers(image(screen()), image(enlarge(screen(), 2)), NOTICES)).toEqual([])
    expect(candidateNumbers(image(screen()), image(enlarge(screen({ fills: { 4: LIGHT } }), 2)), NOTICES)).toEqual([3])
  })

  test('大きい画像は、MAX_PIXELS 以下に縮めてから測る', () => {
    const big = enlarge(screen(), 3)
    const size = workingSize(big.width, big.height)
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_PIXELS * 1.01)
    expect(candidateNumbers(image(big), image(enlarge(screen({ fills: { 1: LIGHT } }), 3)), NOTICES)).toEqual([1])
  })

  test('縦横の比が違う画像 → 重ねられないので、決められない', () => {
    const tall: Pixels = { width: W, height: H + 100, data: new Uint8ClampedArray(W * (H + 100) * 4).fill(255) }
    expect(judgeCandidates(image(screen()), image(tall), [NOTICES[0]])).toEqual([{ number: 1, verdict: 'unsure', reason: 'size_mismatch' }])
  })

  test('画素が無い版 → 決められない', () => {
    expect(judgeCandidates(image(screen()), { kind: 'image', pixels: null }, [NOTICES[0]])).toEqual([{ number: 1, verdict: 'unsure', reason: 'no_pixels' }])
  })

  test('点検の指摘 1: カードの枠だけを変えた → 枠から遠い真ん中の気づきは選ばれず、枠の近くの気づきは選ばれる', () => {
    // かたまりを囲む四角で測ると、枠の内側が全部「中」になる。変わった画素からの距離で測る
    const after = screen()
    const c = card(1)
    const data = after.data as Uint8ClampedArray
    for (let y = c.y; y < c.y + c.h; y++) {
      for (let x = c.x; x < c.x + c.w; x++) {
        const edge = x < c.x + 3 || x >= c.x + c.w - 3 || y < c.y + 3 || y >= c.y + c.h - 3
        if (edge) data.set([...INK, 255], (y * W + x) * 4)
      }
    }
    // 真ん中は、上と下の枠から 45 画素（幅の20分の1は 18 画素）。枠の近くは、左の枠から 10 画素
    const nearEdge = notice(6, [((c.x + 13) / W) * 100, ((c.y + c.h / 2) / H) * 100])
    expect(judgeCandidates(image(screen()), image(after), [NOTICES[0], nearEdge])).toEqual([
      { number: 1, verdict: 'unchanged', reason: 'far' },
      { number: 6, verdict: 'changed', reason: 'near_change' },
    ])
  })

  test('点検の指摘 2: 解像度の違う同じ絵 → 低い方に合わせて比べ、どちらの向きでも選ばれない', () => {
    // 高い方（720×1280）を測る大きさにすると、低い方を引き伸ばすので、ぼけを「変わった」と見てしまう。
    // 高い方には、1画素ごとの細かい模様を足し、低い方は、高い方を 2×2 の面積で平均した物にする
    const high = enlarge(screen(), 2)
    const r = random(99)
    const hd = high.data as Uint8ClampedArray
    for (let i = 0; i < high.width * high.height; i++) {
      const d = Math.floor(r() * 120) - 60
      for (let k = 0; k < 3; k++) hd[i * 4 + k] = hd[i * 4 + k] + d
    }
    const low: Pixels = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }
    const ld = low.data as Uint8ClampedArray
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        for (let k = 0; k < 4; k++) {
          let sum = 0
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) sum += hd[((2 * y + dy) * high.width + 2 * x + dx) * 4 + k]
          ld[(y * W + x) * 4 + k] = Math.round(sum / 4)
        }
      }
    }
    expect(candidateNumbers(image(high), image(low), NOTICES)).toEqual([])
    expect(candidateNumbers(image(low), image(high), NOTICES)).toEqual([])
  })

  test('2回目の点検の指摘 1: 3倍の画像で、帯で 120 画素ずれただけ → 整数の倍率で縮め、ずれも整数のままなので、選ばれない', () => {
    // 小数の倍率で縮めると、ずれが小数の画素になり、字の縁が「変わった」と見えていた
    expect(workingSize(W * 3, H * 3).factor).toBe(3)
    expect(candidateNumbers(image(enlarge(screen(), 3)), image(enlarge(screen({ band: 40 }), 3)), NOTICES)).toEqual([])
  })

  test('2回目の点検の指摘 3: 高い解像度の模様と、それを 2×2 で平均した画像 → 先に低い方へ合わせるので、選ばれない', () => {
    const hw = 1600
    const hh = 1280
    const r = random(7)
    const high: Pixels = { width: hw, height: hh, data: new Uint8ClampedArray(hw * hh * 4) }
    const hd = high.data as Uint8ClampedArray
    for (let i = 0; i < hw * hh; i++) hd.set([Math.floor(r() * 256), Math.floor(r() * 256), Math.floor(r() * 256), 255], i * 4)
    const lw = hw / 2
    const lh = hh / 2
    const low: Pixels = { width: lw, height: lh, data: new Uint8ClampedArray(lw * lh * 4) }
    const ld = low.data as Uint8ClampedArray
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        for (let k = 0; k < 4; k++) {
          let sum = 0
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) sum += hd[((2 * y + dy) * hw + 2 * x + dx) * 4 + k]
          ld[(y * lw + x) * 4 + k] = Math.round(sum / 4)
        }
      }
    }
    const center = [notice(1, [50, 50])]
    expect(candidateNumbers(image(high), image(low), center)).toEqual([])
    expect(candidateNumbers(image(low), image(high), center)).toEqual([])
  })

  test('2回目の点検の指摘 4: 変わった所の端から、ちょうど幅の20分の1（18 画素）の気づきは選ばれ、それより遠いと選ばれない', () => {
    // カード 1 の下の端は y=280。電球の点そのものから測る（画素の真ん中に寄せない）
    const exact = notice(7, [50, (298 / H) * 100])
    const beyond = notice(8, [50, (298.9 / H) * 100])
    expect(judgeCandidates(image(screen()), image(screen({ fills: { 1: LIGHT } })), [exact, beyond])).toEqual([
      { number: 7, verdict: 'changed', reason: 'near_change' },
      { number: 8, verdict: 'unchanged', reason: 'far' },
    ])
  })

  test('点検の指摘 3: 縦か横が 32 画素より小さい画像 → ずれを測れないので、止まらずに「決められない」', () => {
    const tiny: Pixels = { width: 16, height: 40, data: new Uint8ClampedArray(16 * 40 * 4).fill(255) }
    expect(judgeCandidates(image(tiny), image(tiny), [NOTICES[0]])).toEqual([{ number: 1, verdict: 'unsure', reason: 'too_small' }])
  })
})

// ---------------------------------------------------------------- HTML の版の見本

const part = (tag: string, text: string, x: number, y: number, w: number, h: number): Part => ({ tag, text, x, y, w, h })
const layout = (...parts: Part[]): Layout => ({ width: 400, height: 800, parts })
const html = (l: Layout | null): CandidateVersion => ({ kind: 'html', layout: l })
// 電球は、ボタン (100, 200, 120, 40) の上。気づき 2 は、文字の段落の上
const BUTTON = part('button', '新しく始める', 100, 200, 120, 40)
const PARAGRAPH = part('p', '説明の文', 20, 400, 360, 60)
const PREV = layout(BUTTON, PARAGRAPH)
const ON_BUTTON = notice(1, [(160 / 400) * 100, (220 / 800) * 100])
const ON_PARAGRAPH = notice(2, [(200 / 400) * 100, (430 / 800) * 100])

describe('HTML の版（決まり「解決の候補」）', () => {
  test('確かめる項目: ボタンの文字だけを変えた → 選ばれている', () => {
    const next = layout(part('button', '始める', 100, 200, 120, 40), PARAGRAPH)
    expect(judgeCandidates(html(PREV), html(next), [ON_BUTTON, ON_PARAGRAPH])).toEqual([
      { number: 1, verdict: 'changed', reason: 'text' },
      { number: 2, verdict: 'unchanged', reason: 'same' },
    ])
  })

  test('確かめる項目: ボタンを消した → 選ばれている', () => {
    expect(candidateNumbers(html(PREV), html(layout(PARAGRAPH)), [ON_BUTTON, ON_PARAGRAPH])).toEqual([1])
  })

  test('確かめる項目: ボタンを動かしただけ → 選ばれていない', () => {
    const next = layout(part('button', '新しく始める', 180, 520, 120, 40), PARAGRAPH)
    expect(judgeCandidates(html(PREV), html(next), [ON_BUTTON])).toEqual([{ number: 1, verdict: 'unchanged', reason: 'moved' }])
  })

  test('確かめる項目: ボタンの大きさだけを変えた → 選ばれている', () => {
    const next = layout(part('button', '新しく始める', 100, 200, 160, 48), PARAGRAPH)
    expect(judgeCandidates(html(PREV), html(next), [ON_BUTTON])).toEqual([{ number: 1, verdict: 'changed', reason: 'resized' }])
  })

  test('大きさの小数の測り違い（1px 未満）は、変わったと数えない', () => {
    const next = layout(part('button', '新しく始める', 100.4, 200, 120.6, 40.3), PARAGRAPH)
    expect(candidateNumbers(html(PREV), html(next), [ON_BUTTON])).toEqual([])
  })

  test('背景だけの所の気づきは、部品が無いので選ばない', () => {
    expect(judgeCandidates(html(PREV), html(layout(PARAGRAPH)), [notice(3, [5, 5])])).toEqual([{ number: 3, verdict: 'unchanged', reason: 'background' }])
  })

  test('気づきに結び付いた部品（anchor）を持っている時は、点からでなく、それで決める', () => {
    // 点は段落の上だが、結び付いた部品はボタン（付いてきた先など）。ボタンを消すと選ばれる
    const withAnchor: CandidateNotice = { number: 2, point: ON_PARAGRAPH.point, anchor: BUTTON }
    expect(candidateNumbers(html(PREV), html(layout(PARAGRAPH)), [withAnchor])).toEqual([2])
    // 背景だけ（null）と分かっている気づきは、点の下に部品があっても選ばない
    expect(candidateNumbers(html(PREV), html(layout()), [{ number: 1, point: ON_BUTTON.point, anchor: null }])).toEqual([])
  })

  test('部品の地図が無い版 → 決められない', () => {
    expect(judgeCandidates(html(PREV), html(null), [ON_BUTTON])).toEqual([{ number: 1, verdict: 'unsure', reason: 'no_layout' }])
  })

  test('押した所に重なる部品のうち、いちばん小さい物に結び付く', () => {
    const inner = part('span', '小さい', 140, 210, 40, 20)
    expect(partAt(layout(BUTTON, inner), ON_BUTTON.point)).toBe(inner)
    expect(partAt(layout(BUTTON, inner), [1, 1])).toBeNull()
  })
})

describe('種類が違う時', () => {
  test('画像 → HTML、HTML → 画像 は、道具は選ばない（「解決」を押したカードの気づきだけが、画面の側で選ばれる）', () => {
    expect(candidateNumbers(image(screen()), html(PREV), [ON_BUTTON])).toEqual([])
    expect(judgeCandidates(html(PREV), image(screen()), [ON_BUTTON])).toEqual([{ number: 1, verdict: 'unsure', reason: 'kind_mismatch' }])
  })

  test('気づきが無い時は、空', () => {
    expect(candidateNumbers(image(screen()), image(screen({ band: 40 })), [])).toEqual([])
  })
})

// ---------------------------------------------------------------- 比べた結果（8版の決まり「測っている所」で見せる物）

/** 割合の四角を、小数 1 桁に丸める（比べやすくするため） */
const round1 = (b: { x: number; y: number; width: number; height: number }) => ({
  x: Math.round(b.x * 10) / 10,
  y: Math.round(b.y * 10) / 10,
  width: Math.round(b.width * 10) / 10,
  height: Math.round(b.height * 10) / 10,
})

describe('比べた結果（compareVersions）', () => {
  test('画像: 帯でずれ、カード 1 の色を変えた → 全体のずれは下へ 40、変わった所は後の画面のカード 1 の所で、気づき 1 がある', () => {
    const result = compareVersions(image(screen()), image(screen({ band: 40, fills: { 1: LIGHT } })), NOTICES)
    expect(result).toMatchObject({ compared: true, reason: null, kind: 'image', shift: { dx: 0, dy: 40 }, candidates: [1] })
    const withNotice = result.areas.filter((a) => a.notices.length > 0)
    expect(withNotice).toHaveLength(1)
    expect(withNotice[0]).toMatchObject({ on: 'next', reason: 'pixels', notices: [1] })
    // 後の画面のカード 1 は (16, 230, 328, 90)。かたまりは、その中に収まる
    const box = withNotice[0].box
    const c = card(1)
    expect(box.x).toBeGreaterThanOrEqual((c.x / W) * 100 - 0.01)
    expect(box.y).toBeGreaterThanOrEqual(((c.y + 40) / H) * 100 - 0.01)
    expect(box.x + box.width).toBeLessThanOrEqual(((c.x + c.w) / W) * 100 + 0.01)
    expect(box.y + box.height).toBeLessThanOrEqual(((c.y + 40 + c.h) / H) * 100 + 0.01)
    // 候補は、気づきがある所の気づきを合わせた物と同じ
    expect([...new Set(result.areas.flatMap((a) => a.notices))].sort((a, b) => a - b)).toEqual(result.candidates)
  })

  test('画像: 帯でずれただけ → 全体のずれは下へ 40、気づきがある変わった所は無い', () => {
    const result = compareVersions(image(screen()), image(screen({ band: 40 })), NOTICES)
    expect(result.shift).toEqual({ dx: 0, dy: 40 })
    expect(result.areas.filter((a) => a.notices.length > 0)).toEqual([])
  })

  test('画像: 3倍の画像の全体のずれは、前の画像の画素で返す（120）', () => {
    const result = compareVersions(image(enlarge(screen(), 3)), image(enlarge(screen({ band: 40 }), 3)), [])
    expect(result.shift).toEqual({ dx: 0, dy: 120 })
  })

  test('画像: 同じ画像 → 変わった所は無く、全体のずれは (0, 0)', () => {
    expect(compareVersions(image(screen()), image(screen()), NOTICES)).toMatchObject({ areas: [], shift: { dx: 0, dy: 0 }, candidates: [] })
  })

  test('HTML: 文字・大きさ・無くなった・場所だけ を、それぞれの札と四角で返す。気づきが無い部品も見る', () => {
    const title = part('h1', '見出し', 20, 20, 360, 40)
    const link = part('a', '使い方', 300, 600, 60, 20)
    const prevLayout = layout(BUTTON, PARAGRAPH, title, link)
    // ボタンの文字を変え（幅も少し変わる）、段落は大きさを変え、見出しは動かすだけ、リンクは消す
    const nextLayout = layout(part('button', '始める', 100, 200, 100, 40), part('p', '説明の文', 20, 400, 360, 90), part('h1', '見出し', 20, 60, 360, 40))
    const result = compareVersions(html(prevLayout), html(nextLayout), [ON_BUTTON, ON_PARAGRAPH, notice(3, [10, 3.5])])
    expect(result).toMatchObject({ compared: true, kind: 'html', shift: null, candidates: [1, 2] })
    expect(result.areas.map((a) => ({ ...a, box: round1(a.box) }))).toEqual([
      { on: 'next', reason: 'text', box: { x: 25, y: 25, width: 25, height: 5 }, notices: [1] },
      { on: 'next', reason: 'size', box: { x: 5, y: 50, width: 90, height: 11.3 }, notices: [2] },
      { on: 'prev', reason: 'gone', box: { x: 75, y: 75, width: 15, height: 2.5 }, notices: [] },
    ])
    // 見出しの上の気づき 3 は、場所が変わっただけ
    expect(result.judgements.find((j) => j.number === 3)).toEqual({ number: 3, verdict: 'unchanged', reason: 'moved' })
  })

  test('HTML: ボタンを動かし、文字も変えた（重ならない） → 「無くなった」として、前の画面の上に出す', () => {
    const result = compareVersions(html(PREV), html(layout(part('button', '始める', 100, 600, 120, 40), PARAGRAPH)), [ON_BUTTON])
    expect(result.areas).toEqual([{ on: 'prev', reason: 'gone', box: { x: 25, y: 25, width: 30, height: 5 }, notices: [1] }])
  })

  test('種類が違う時 → 比べず、理由は kind_mismatch', () => {
    expect(compareVersions(image(screen()), html(PREV), [ON_BUTTON])).toEqual({
      compared: false,
      reason: 'kind_mismatch',
      kind: 'mixed',
      areas: [],
      shift: null,
      judgements: [{ number: 1, verdict: 'unsure', reason: 'kind_mismatch' }],
      candidates: [],
    })
  })

  test('部品の地図が無い・画素が無い・大きさが合わない時も、比べなかった理由を返す', () => {
    expect(compareVersions(html(PREV), html(null), []).reason).toBe('no_layout')
    expect(compareVersions(image(screen()), { kind: 'image', pixels: null }, []).reason).toBe('no_pixels')
    const tiny: Pixels = { width: 16, height: 40, data: new Uint8ClampedArray(16 * 40 * 4).fill(255) }
    expect(compareVersions(image(tiny), image(tiny), []).reason).toBe('too_small')
  })
})
