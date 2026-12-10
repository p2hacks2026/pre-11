import { measureChanges } from '../scripts/diff-check-core.mjs'
import type { Layout, Part } from './layout.ts'
import { samePart } from './follow.ts'
import type { Point } from './notices.ts'

// 解決の候補（決まり「解決の候補」）。「解決する気づきを選ぶ」で、初めから選んでおく気づきを決める。
// 画面と切り離した、入力と出力だけの計算。端末（ブラウザ）の中で動かす（画像の画素は、端末が canvas から取る）。
//
// 決まりの文（仕様書 docs/spec.md 7版の文そのまま）:
//   決まり「解決の候補」:
//     「解決する気づきを選ぶ」で、道具は、修正後の画面で変わった所にある気づきを、初めから選んでおく。HTML の版では、
//     気づきが結び付いた部品が、修正後の画面で、無い時、大きさが変わった時、中の文字が変わった時に、その気づきが選ばれている。
//     部品の場所が変わっただけの時は、選ばれていない（電球は、動いた先に付いてくる）。画像の版では、前の画面と比べて、
//     絵が変わった所に電球がある時に、その気づきが選ばれている。画像の全体が同じだけずれただけの所（上に帯が足されて、
//     全体が下へずれた、など）は、変わった所と数えない。道具が、変わったかどうかを決められなかった所にある気づきは、
//     選ばれていない。前の画面と修正後の画面で、種類が違う時（画像と HTML）は、「解決」を押したカードの気づきだけが選ばれている
//   まだ決めていないこと（仮の答え）:
//     新しい版で、同じ部品を決める方法: 部品の種類と、中の文字が同じ物を、同じ部品とする。2つ以上ある時は、元の場所に
//       いちばん近い物（解決の候補でも、これで同じ部品を決める）
//     気づきを、どの部品に結び付けるか（HTML の版）: 押した所に重なる部品のうち、いちばん小さい物。部品が無い所（背景だけ）は、
//       割合が同じ所に出る
//     画像の版で、変わった所を、どう決めるか: 前の画像と修正後の画像を、まず、ずれを測って重ね、重ねても色が違う所のかたまりを、
//       変わった所とする。電球が、変わった所の中か、その端から画面の幅の20分の1までにある時に、変わった所にあるとする。
//       ずれを測れなかった所は、決められなかった所とする
//
// 文を、計算にした時の決め（結果を見る前に決めた物。変えた時は、PR に書く）:
//   - 返すのは、道具が選んだ気づきだけ。「解決」を押したカードの気づきは、画面の側で足す（種類が違う時に、空を返すのは、そのため）
//   - HTML: 部品が「無い」「中の文字が変わった」は、どちらも、同じ部品（種類と中の文字が同じ物）が見つからない時。
//     「大きさが変わった」は、幅か高さが SIZE_TOLERANCE（CSS の px）以上違う時。小数の測り違いを、変わったと数えないため
//   - HTML: 結び付いた部品は、気づきに持っている物（anchor）を使う。持っていない時（undefined）だけ、電球の点から決める。
//     背景だけ（null）の気づきは、部品が無いので、選ばない。どちらかの版の部品の地図が無い時は、決められないので、選ばない
//   - 画像: 直しの検算の道具（scripts/diff-check-core.mjs）で、ずれを測って重ね、残ったかたまり（changes）を「変わった所」とする。
//     条件の値（DEFAULTS）は、そのまま使う
//   - 画像: かたまりの画素を、その画素で採ったずれの分だけ戻して、前の画像の上に置き直す（電球は、前の画像の上にあるため。
//     #124 と同じ戻し方）。「中か、端から幅の20分の1まで」は、電球の点から、置き直した変わった画素（画素の四角）のどれかまでの
//     距離が、画像の幅 ÷ 20 以下の時
//     【点検の後で直した】最初は、かたまりを囲む四角までの距離にしていた。枠だけを変えたパネルの真ん中のように、
//     変わった画素から遠い所まで選んでしまうため、画素までの距離にした
//   - 画像: 電球の点の画素（前の画像）に、後の画像のどの画素も戻ってこない時は、「ずれを測れなかった所」として、選ばない
//     （近くにかたまりがあっても、選ばない）
//   - 画像: 前と後を、同じ大きさに縮めてから測る。大きさは、画素の数が少ない方の画像を、MAX_PIXELS 以下になるまで縮めた物
//     （画面が止まらないように。縮める時は、画素の面積で平均する）。透ける画素は、白の上に置いた色にする（道具の PNG の読み方と同じ）
//     【点検の後で直した】最初は前の画像から大きさを決めていた。後の画像の解像度が低い時に、引き伸ばしたぼけを「変わった」と見るため、
//     どちらも引き伸ばさない大きさにした
//   - 画像: 測る大きさの縦か横が MIN_SIDE（道具の窓の下限）より小さい時は、ずれを測れないので、決められない（点検の後で足した）
//   - 画像: 前と後で、縦横の比が ASPECT_TOLERANCE より違う時は、重ねられないので、決められない（選ばない）
//
// 入力と出力:
//   judgeCandidates(prev, next, notices): 気づきごとの判定（理由つき）。candidateNumbers は、選ぶ気づきの番号だけ（小さい順）
//   prev は、いちばん新しい版。next は、修正後の画面。notices は、解決していない気づき（電球の点は、prev の上の割合）

/** 画像の画素（canvas の ImageData と同じ形。1画素 4 つ、R・G・B・A の順、0〜255） */
export type Pixels = { width: number; height: number; data: ArrayLike<number> }

/** 版の形。画像の版は画素、HTML の版は部品の地図（無い時は null） */
export type CandidateVersion = { kind: 'image'; pixels: Pixels | null } | { kind: 'html'; layout: Layout | null }

/** 気づき1つ。point は電球の点（prev の画面の左上からの割合 %）。anchor は、prev の上で結び付いた部品（null は背景だけ） */
export type CandidateNotice = { number: number; point: Point; anchor?: Part | null }

/**
 * 判定。changed: 変わった所にある（選ぶ）。unchanged: 変わっていない。unsure: 決められない
 * reason: gone（部品が無いか、中の文字が変わった）／resized／moved（場所だけ）／same／background／no_layout／
 *   near_change（変わった所の中か近く）／far／unseen（ずれを測れなかった所）／no_pixels／size_mismatch／too_small／kind_mismatch
 */
export type CandidateJudgement = { number: number; verdict: 'changed' | 'unchanged' | 'unsure'; reason: string }

/** 大きさが変わったと数える差（CSS の px） */
export const SIZE_TOLERANCE = 1

/** 測る画素の数の上限。これより大きい画像は、縮めてから測る */
export const MAX_PIXELS = 500_000

/** 縦横の比の違いの上限（割合）。これより違うと、重ねられない */
export const ASPECT_TOLERANCE = 0.01

/** 測る大きさの縦と横の下限（画素）。道具の窓の一辺の下限と同じ */
export const MIN_SIDE = 32

/** 電球の点から、変わった所までの距離の上限（画像の幅に対する割合） */
export const NEAR_FRACTION = 1 / 20

/** 選ぶ気づきの番号（小さい順） */
export function candidateNumbers(prev: CandidateVersion, next: CandidateVersion, notices: CandidateNotice[]): number[] {
  return judgeCandidates(prev, next, notices)
    .filter((j) => j.verdict === 'changed')
    .map((j) => j.number)
    .sort((a, b) => a - b)
}

/** 気づきごとの判定 */
export function judgeCandidates(prev: CandidateVersion, next: CandidateVersion, notices: CandidateNotice[]): CandidateJudgement[] {
  if (notices.length === 0) return []
  const all = (verdict: CandidateJudgement['verdict'], reason: string) => notices.map((n) => ({ number: n.number, verdict, reason }))
  if (prev.kind === 'html' && next.kind === 'html') return judgeHtml(prev.layout, next.layout, notices)
  if (prev.kind === 'image' && next.kind === 'image') {
    if (!prev.pixels || !next.pixels) return all('unsure', 'no_pixels')
    return judgeImage(prev.pixels, next.pixels, notices)
  }
  // 種類が違う時は、道具は選ばない（「解決」を押したカードの気づきだけが、画面の側で選ばれる）
  return all('unsure', 'kind_mismatch')
}

// ---------------------------------------------------------------- HTML

/** 押した所に重なる部品のうち、いちばん小さい物（同じ面積なら、地図の中で先の物）。無い時は null */
export function partAt(layout: Layout, [px, py]: Point): Part | null {
  const x = (px * layout.width) / 100
  const y = (py * layout.height) / 100
  let best: Part | null = null
  for (const part of layout.parts) {
    if (x < part.x || x > part.x + part.w || y < part.y || y > part.y + part.h) continue
    if (!best || part.w * part.h < best.w * best.h) best = part
  }
  return best
}

function judgeHtml(prev: Layout | null, next: Layout | null, notices: CandidateNotice[]): CandidateJudgement[] {
  return notices.map(({ number, point, anchor }) => {
    if (!prev || !next) return { number, verdict: 'unsure', reason: 'no_layout' }
    const part = anchor !== undefined ? anchor : partAt(prev, point)
    if (!part) return { number, verdict: 'unchanged', reason: 'background' }
    const same = samePart(part, next)
    if (!same) return { number, verdict: 'changed', reason: 'gone' }
    if (Math.abs(same.w - part.w) >= SIZE_TOLERANCE || Math.abs(same.h - part.h) >= SIZE_TOLERANCE) {
      return { number, verdict: 'changed', reason: 'resized' }
    }
    const moved = same.x !== part.x || same.y !== part.y
    return { number, verdict: 'unchanged', reason: moved ? 'moved' : 'same' }
  })
}

// ---------------------------------------------------------------- 画像

type Gray = { luminance: Float32Array; rgb: Uint8Array }

/** 画素を、w×h に縮めて（面積で平均して）、明るさと色にする。透ける画素は、白の上に置く */
function toGray(pixels: Pixels, w: number, h: number): Gray {
  const { width: sw, height: sh, data } = pixels
  if (data.length !== sw * sh * 4) throw new Error('画素の数が、幅×高さ×4 と合いません')
  const luminance = new Float32Array(w * h)
  const rgb = new Uint8Array(w * h * 3)
  const fx = sw / w
  const fy = sh / h
  for (let y = 0; y < h; y++) {
    const y0 = y * fy
    const y1 = y0 + fy
    for (let x = 0; x < w; x++) {
      const x0 = x * fx
      const x1 = x0 + fx
      let r = 0
      let g = 0
      let b = 0
      let area = 0
      for (let sy = Math.floor(y0); sy < Math.min(sh, Math.ceil(y1)); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy)
        for (let sx = Math.floor(x0); sx < Math.min(sw, Math.ceil(x1)); sx++) {
          const wgt = wy * (Math.min(x1, sx + 1) - Math.max(x0, sx))
          if (wgt <= 0) continue
          const p = (sy * sw + sx) * 4
          const a = data[p + 3] / 255
          r += wgt * (data[p] * a + 255 * (1 - a))
          g += wgt * (data[p + 1] * a + 255 * (1 - a))
          b += wgt * (data[p + 2] * a + 255 * (1 - a))
          area += wgt
        }
      }
      r /= area
      g /= area
      b /= area
      const i = y * w + x
      luminance[i] = 0.299 * r + 0.587 * g + 0.114 * b
      rgb[i * 3] = Math.round(r)
      rgb[i * 3 + 1] = Math.round(g)
      rgb[i * 3 + 2] = Math.round(b)
    }
  }
  return { luminance, rgb }
}

/** 測る大きさ。前の画像を、画素の数が MAX_PIXELS 以下になるまで縮めた大きさ */
export function workingSize(width: number, height: number): { width: number; height: number } {
  const f = Math.max(1, Math.sqrt((width * height) / MAX_PIXELS))
  return { width: Math.max(1, Math.round(width / f)), height: Math.max(1, Math.round(height / f)) }
}

function judgeImage(prev: Pixels, next: Pixels, notices: CandidateNotice[]): CandidateJudgement[] {
  const aspectPrev = prev.width / prev.height
  const aspectNext = next.width / next.height
  if (Math.abs(aspectNext / aspectPrev - 1) > ASPECT_TOLERANCE) {
    return notices.map((n) => ({ number: n.number, verdict: 'unsure', reason: 'size_mismatch' }))
  }
  // 画素の数が少ない方から、測る大きさを決める（どちらも引き伸ばさない）
  const base = next.width * next.height < prev.width * prev.height ? next : prev
  const { width: w, height: h } = workingSize(base.width, base.height)
  if (w < MIN_SIDE || h < MIN_SIDE) return notices.map((n) => ({ number: n.number, verdict: 'unsure', reason: 'too_small' }))
  const before = toGray(prev, w, h)
  const after = toGray(next, w, h)
  const result = measureChanges(before.luminance, after.luminance, w, h, {
    color: { before: before.rgb, after: after.rgb },
    pixelMap: true,
  })
  const map = result.pixelMap
  if (!map) throw new Error('画素ごとの地図が返りませんでした')

  // 前の画像の画素のうち、後の画像の、ずれを測れた画素が戻ってくる物
  const seen = new Uint8Array(w * h)
  // 残したかたまりの画素を、前の画像の上に置き直した物（前の画像の外へ出る画素は、電球から遠いので捨てる）
  const changed = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const id = map.shiftOf[i]
      if (id < 0) continue
      const sx = x - map.shifts[id].dx
      const sy = y - map.shifts[id].dy
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) seen[sy * w + sx] = 1
      if (map.blobOf[i] >= 0 && sx >= 0 && sx < w && sy >= 0 && sy < h) changed[sy * w + sx] = 1
    }
  }

  const near = w * NEAR_FRACTION
  return notices.map(({ number, point }) => {
    const bx = Math.min(w - 1, Math.max(0, Math.floor((point[0] * w) / 100)))
    const by = Math.min(h - 1, Math.max(0, Math.floor((point[1] * h) / 100)))
    if (!seen[by * w + bx]) return { number, verdict: 'unsure', reason: 'unseen' }
    // 点は画素の真ん中
    return nearChange(changed, w, h, bx + 0.5, by + 0.5, near)
      ? { number, verdict: 'changed', reason: 'near_change' }
      : { number, verdict: 'unchanged', reason: 'far' }
  })
}

/** 点 (cx, cy) から距離 near までに、変わった画素（画素の四角）があるか。点の周りの四角の中だけを見る */
function nearChange(changed: Uint8Array, w: number, h: number, cx: number, cy: number, near: number): boolean {
  const x0 = Math.max(0, Math.floor(cx - near - 1))
  const x1 = Math.min(w - 1, Math.ceil(cx + near))
  const y0 = Math.max(0, Math.floor(cy - near - 1))
  const y1 = Math.min(h - 1, Math.ceil(cy + near))
  for (let y = y0; y <= y1; y++) {
    const dy = Math.max(y - cy, 0, cy - (y + 1))
    for (let x = x0; x <= x1; x++) {
      if (!changed[y * w + x]) continue
      const dx = Math.max(x - cx, 0, cx - (x + 1))
      if (Math.hypot(dx, dy) <= near) return true
    }
  }
  return false
}
