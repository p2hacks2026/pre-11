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
//   - 画像: 画素の数が多い方を、少ない方の大きさに縮めて合わせ、その後に両方を、画素の数が MAX_PIXELS 以下になるまで、
//     同じ整数の倍率で縮めてから測る（画面が止まらないように。縮める時は、画素の面積で平均する）。透ける画素は、白の上に置いた色にする
//     （道具の PNG の読み方と同じ）
//     【点検の後で直した（1回目）】最初は前の画像から大きさを決めていた。後の画像の解像度が低い時に、引き伸ばしたぼけを「変わった」と
//     見るため、どちらも引き伸ばさない大きさにした
//     【点検の後で直した（2回目）】両方を別々に3つ目の大きさへ縮めると、解像度だけの違いを「変わった」と見る事があったため、先に低い方へ
//     合わせる。縮める倍率は、整数にした（小数の倍率だと、端末の倍率 2 や 3 の倍数のずれが、縮めた後に小数の画素のずれになり、
//     道具は整数のずれでしか重ねないので、字の縁が「変わった」と見えるため）
//   - 画像: 測る大きさの縦か横が MIN_SIDE（道具の窓の下限）より小さい時は、ずれを測れないので、決められない（点検の後で足した）
//   - 分かっている限り（2回目の点検の指摘。直していない）: 道具が測れるずれは、窓の半分（測る大きさで ±63 画素）まで。
//     それを少し超える帯（65 画素など）では、窓のずれが折り返して（+65 を −63 と）測られ、変わっていない所の気づきを選ぶ事がある。
//     道具の測り方を変える事になるので、ここでは直していない（PR に書く）
//   - 画像: 前と後で、縦横の比が ASPECT_TOLERANCE より違う時は、重ねられないので、決められない（選ばない）
//
//   - 比べた結果（compareVersions。8版の決まり「測っている所」で、画面に見せるため）:
//     画像: 変わった所 = 道具が残したかたまり。後の画面の上の、かたまりを囲む四角。その所にある気づき = 電球の点から、その
//       かたまりの画素（前の画像の上に置き直した物）までが、幅の20分の1以下の気づき（候補と同じ決め方。ずれを測れなかった所の
//       気づきは入れない）。全体のずれ = 測れた窓がいちばん多いずれ（前の画像の画素で。右と下が正。平らな窓は数えない。
//       結果を見た後に決めた: 初めは採った画素の数で決めたが、本物の画面で、平らな白い所の (0,0) が多く、下へ 63 ずれた画面を
//       「ずれていない」と出したため）
//     HTML: 前の版の部品ごとに、同じ部品（種類と中の文字が同じ物）を探す。見つかって、幅か高さが変わった → 「大きさ」（後の画面の
//       上の、その部品の四角）。見つからない時、後の版の、同じ種類で、どの前の部品とも同じ部品になっていない部品のうち、前の部品の
//       四角と重なる物があれば → 「文字」（後の画面の上の、重なりがいちばん大きい部品の四角）。無ければ → 「無くなった」（前の画面の
//       上の、前の部品の四角）。場所が変わっただけの部品は、入れない。後の版で増えた部品も、入れない（決まりの理由に無いため）
//     四角は、その画面の幅と高さの割合（%）。電球の点と同じ持ち方
//
// 入力と出力:
//   compareVersions(prev, next, notices): 比べた結果（変わった所、全体のずれ、気づきごとの判定、候補）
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
 * reason: gone（部品が無くなった）／text（中の文字が変わった）／resized／moved（場所だけ）／same／background／no_layout／
 *   near_change（変わった所の中か近く）／far／unseen（ずれを測れなかった所）／no_pixels／size_mismatch／too_small／kind_mismatch
 */
export type CandidateJudgement = { number: number; verdict: 'changed' | 'unchanged' | 'unsure'; reason: string }

/** 四角（左上からの割合 %） */
export type AreaBox = { x: number; y: number; width: number; height: number }

/**
 * 変わった所1つ。on は、四角がどちらの画面の上か（prev: 前、next: 後）。
 * reason: pixels（画像で、重ねても違う所）／text（文字が変わった）／size（大きさが変わった）／gone（無くなった）。
 * notices は、その所にある気づきの番号（小さい順）
 */
export type ChangedArea = { on: 'prev' | 'next'; box: AreaBox; reason: 'pixels' | 'text' | 'size' | 'gone'; notices: number[] }

/** 比べなかった理由 */
export type NotComparedReason = 'kind_mismatch' | 'no_pixels' | 'no_layout' | 'size_mismatch' | 'too_small'

/**
 * 比べた結果。compared が false の時は、reason に比べなかった理由が入り、変わった所も候補も空。
 * shift は、画像の時の全体のずれ（前の画像の画素。右と下が正）。HTML の時と、ずれを測れた窓が1つも無い時は null
 */
export type Comparison = {
  compared: boolean
  reason: NotComparedReason | null
  kind: 'image' | 'html' | 'mixed'
  areas: ChangedArea[]
  shift: { dx: number; dy: number } | null
  judgements: CandidateJudgement[]
  candidates: number[]
}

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
  return notices.length === 0 ? [] : compareVersions(prev, next, notices).candidates
}

/** 気づきごとの判定 */
export function judgeCandidates(prev: CandidateVersion, next: CandidateVersion, notices: CandidateNotice[]): CandidateJudgement[] {
  return notices.length === 0 ? [] : compareVersions(prev, next, notices).judgements
}

/** 前と後を比べた結果（入力と出力は、このファイルの頭のとおり）。気づきが無くても、変わった所は返す */
export function compareVersions(prev: CandidateVersion, next: CandidateVersion, notices: CandidateNotice[]): Comparison {
  const kind = prev.kind === next.kind ? prev.kind : 'mixed'
  const notCompared = (reason: NotComparedReason): Comparison => ({
    compared: false,
    reason,
    kind,
    areas: [],
    shift: null,
    judgements: notices.map((n) => ({ number: n.number, verdict: 'unsure', reason })),
    candidates: [],
  })
  let found: { areas: ChangedArea[]; shift: { dx: number; dy: number } | null; judgements: CandidateJudgement[] } | NotComparedReason
  if (prev.kind === 'html' && next.kind === 'html') {
    found = prev.layout && next.layout ? compareHtml(prev.layout, next.layout, notices) : 'no_layout'
  } else if (prev.kind === 'image' && next.kind === 'image') {
    found = prev.pixels && next.pixels ? compareImage(prev.pixels, next.pixels, notices) : 'no_pixels'
  } else {
    // 種類が違う時は、比べない（「解決」を押したカードの気づきだけが、画面の側で選ばれる）
    found = 'kind_mismatch'
  }
  if (typeof found === 'string') return notCompared(found)
  const candidates = found.judgements
    .filter((j) => j.verdict === 'changed')
    .map((j) => j.number)
    .sort((a, b) => a - b)
  return { compared: true, reason: null, kind, ...found, candidates }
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

const partKey = (p: Part) => `${p.tag}|${p.text}|${p.x}|${p.y}|${p.w}|${p.h}`
const overlapArea = (a: Part, b: Part) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const percentBox = (p: Part, layout: Layout): AreaBox => ({
  x: (p.x / layout.width) * 100,
  y: (p.y / layout.height) * 100,
  width: (p.w / layout.width) * 100,
  height: (p.h / layout.height) * 100,
})
const sizeChanged = (a: Part, b: Part) => Math.abs(a.w - b.w) >= SIZE_TOLERANCE || Math.abs(a.h - b.h) >= SIZE_TOLERANCE

function compareHtml(prev: Layout, next: Layout, notices: CandidateNotice[]) {
  // 後の版の部品のうち、前の版のどれかの部品と同じ部品になった物（文字が変わった部品の相手にしない）
  const matched = new Set<Part>()
  const sames = prev.parts.map((p) => {
    const q = samePart(p, next)
    if (q) matched.add(q)
    return q
  })
  // 前の部品1つを見る。変わっていない時（場所だけを含む）は null
  const classify = (p: Part, q: Part | null): { reason: ChangedArea['reason']; on: 'prev' | 'next'; part: Part } | null => {
    if (q) return sizeChanged(p, q) ? { reason: 'size', on: 'next', part: q } : null
    let best: { part: Part; overlap: number } | null = null
    for (const c of next.parts) {
      if (c.tag !== p.tag || c.text === p.text || matched.has(c)) continue
      const overlap = overlapArea(p, c)
      if (overlap > 0 && (!best || overlap > best.overlap)) best = { part: c, overlap }
    }
    if (best) {
      matched.add(best.part)
      return { reason: 'text', on: 'next', part: best.part }
    }
    return { reason: 'gone', on: 'prev', part: p }
  }
  const areas: ChangedArea[] = []
  // 前の部品の key → 変わった所
  const byPart = new Map<string, ChangedArea>()
  const addArea = (p: Part, q: Part | null) => {
    const key = partKey(p)
    if (byPart.has(key)) return byPart.get(key) ?? null
    const c = classify(p, q)
    if (!c) return null
    const area: ChangedArea = { on: c.on, box: percentBox(c.part, c.on === 'prev' ? prev : next), reason: c.reason, notices: [] }
    byPart.set(key, area)
    areas.push(area)
    return area
  }
  prev.parts.forEach((p, k) => addArea(p, sames[k]))

  const judgements: CandidateJudgement[] = notices.map(({ number, point, anchor }) => {
    const part = anchor !== undefined ? anchor : partAt(prev, point)
    if (!part) return { number, verdict: 'unchanged', reason: 'background' }
    // 結び付いた部品が、前の版の地図に無い時（気づきに持っている部品）も、同じ決め方で見る
    const same = samePart(part, next)
    const area = byPart.get(partKey(part)) ?? addArea(part, same)
    if (area) {
      area.notices.push(number)
      return { number, verdict: 'changed', reason: area.reason === 'size' ? 'resized' : area.reason }
    }
    const moved = !!same && (same.x !== part.x || same.y !== part.y)
    return { number, verdict: 'unchanged', reason: moved ? 'moved' : 'same' }
  })
  for (const area of areas) area.notices.sort((a, b) => a - b)
  return { areas, shift: null, judgements }
}

// ---------------------------------------------------------------- 画像

type Gray = { luminance: Float32Array; rgb: Uint8Array }

/** 画素を、色（1画素 3 つ、0〜255 の小数）にする。透ける画素は、白の上に置く（道具の PNG の読み方と同じ） */
function opaque(pixels: Pixels): Float32Array {
  const { width, height, data } = pixels
  if (data.length !== width * height * 4) throw new Error('画素の数が、幅×高さ×4 と合いません')
  const out = new Float32Array(width * height * 3)
  for (let i = 0; i < width * height; i++) {
    const a = data[i * 4 + 3] / 255
    for (let k = 0; k < 3; k++) out[i * 3 + k] = data[i * 4 + k] * a + 255 * (1 - a)
  }
  return out
}

/** 色の画像（sw×sh）の左上の cw×ch の範囲を、w×h に縮める（画素の面積で平均する） */
function shrink(src: Float32Array, sw: number, sh: number, w: number, h: number, cw = sw, ch = sh): Float32Array {
  if (w === sw && h === sh && cw === sw && ch === sh) return src
  const out = new Float32Array(w * h * 3)
  const fx = cw / w
  const fy = ch / h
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
          const p = (sy * sw + sx) * 3
          r += wgt * src[p]
          g += wgt * src[p + 1]
          b += wgt * src[p + 2]
          area += wgt
        }
      }
      const i = (y * w + x) * 3
      out[i] = r / area
      out[i + 1] = g / area
      out[i + 2] = b / area
    }
  }
  return out
}

/** 色を、道具に渡す明るさと色（整数）にする */
function toGray(color: Float32Array, n: number): Gray {
  const luminance = new Float32Array(n)
  const rgb = new Uint8Array(n * 3)
  for (let i = 0; i < n; i++) {
    const r = color[i * 3]
    const g = color[i * 3 + 1]
    const b = color[i * 3 + 2]
    luminance[i] = 0.299 * r + 0.587 * g + 0.114 * b
    rgb[i * 3] = Math.round(r)
    rgb[i * 3 + 1] = Math.round(g)
    rgb[i * 3 + 2] = Math.round(b)
  }
  return { luminance, rgb }
}

/**
 * 測る大きさ。画素の数が MAX_PIXELS 以下になるまで、整数の倍率 factor で縮めた大きさ（端の余りは捨てる）。
 * 整数で縮めるのは、端末の倍率（2 や 3）の倍数のずれが、縮めた後も整数の画素のずれのままになるようにするため
 */
export function workingSize(width: number, height: number): { factor: number; width: number; height: number } {
  const factor = Math.max(1, Math.ceil(Math.sqrt((width * height) / MAX_PIXELS) - 1e-9))
  return { factor, width: Math.floor(width / factor), height: Math.floor(height / factor) }
}

function compareImage(prev: Pixels, next: Pixels, notices: CandidateNotice[]) {
  const aspectPrev = prev.width / prev.height
  const aspectNext = next.width / next.height
  if (Math.abs(aspectNext / aspectPrev - 1) > ASPECT_TOLERANCE) return 'size_mismatch' as const
  // 画素の数が少ない方（base）に、もう片方を合わせてから（どちらも引き伸ばさない）、両方を同じ整数の倍率で縮める
  const base = next.width * next.height < prev.width * prev.height ? next : prev
  const { width: bw, height: bh } = base
  const { factor: f, width: w, height: h } = workingSize(bw, bh)
  if (w < MIN_SIDE || h < MIN_SIDE) return 'too_small' as const
  const onBase = (pixels: Pixels) => shrink(opaque(pixels), pixels.width, pixels.height, bw, bh)
  const before = toGray(shrink(onBase(prev), bw, bh, w, h, w * f, h * f), w * h)
  const after = toGray(shrink(onBase(next), bw, bh, w, h, w * f, h * f), w * h)
  const result = measureChanges(before.luminance, after.luminance, w, h, {
    color: { before: before.rgb, after: after.rgb },
    pixelMap: true,
  })
  const map = result.pixelMap
  if (!map) throw new Error('画素ごとの地図が返りませんでした')

  // 前の画像の画素のうち、後の画像の、ずれを測れた画素が戻ってくる物
  const seen = new Uint8Array(w * h)
  // 残したかたまりの画素を、前の画像の上に置き直した物（かたまりの番号 + 1。0 は無し）。前の画像の外へ出る画素は、電球から
  // 遠いので捨てる。前の画像の同じ画素に、2つのかたまりの画素が戻ってくる時は、後に見た方
  const changed = new Int32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const id = map.shiftOf[i]
      if (id < 0) continue
      const sx = x - map.shifts[id].dx
      const sy = y - map.shifts[id].dy
      if (sx >= 0 && sx < w && sy >= 0 && sy < h) seen[sy * w + sx] = 1
      if (map.blobOf[i] >= 0 && sx >= 0 && sx < w && sy >= 0 && sy < h) changed[sy * w + sx] = map.blobOf[i] + 1
    }
  }

  // 変わった所（後の画面の上の、かたまりを囲む四角。割合）
  const areas: ChangedArea[] = result.changes.map((c) => ({
    on: 'next',
    box: { x: ((c.x * f) / bw) * 100, y: ((c.y * f) / bh) * 100, width: ((c.width * f) / bw) * 100, height: ((c.height * f) / bh) * 100 },
    reason: 'pixels',
    notices: [],
  }))
  // 全体のずれ（測れた窓がいちばん多いずれ。同じ数なら、道具が先に並べたずれ）。平らな窓は、どうずらしても同じ絵なので数えない。
  // 前の画像の画素に直す
  const top = result.shifts[0]
  const scale = (f * prev.width) / bw
  const shift = top ? { dx: top.dx * scale + 0, dy: top.dy * scale + 0 } : null

  // 幅の20分の1（測る大きさの画素で）
  const near = (bw / f) * NEAR_FRACTION
  const judgements: CandidateJudgement[] = notices.map(({ number, point }) => {
    // 電球の点（測る大きさの画素で。小数のまま）
    const cx = (point[0] * bw) / 100 / f
    const cy = (point[1] * bh) / 100 / f
    const bx = Math.min(w - 1, Math.max(0, Math.floor(cx)))
    const by = Math.min(h - 1, Math.max(0, Math.floor(cy)))
    if (!seen[by * w + bx]) return { number, verdict: 'unsure', reason: 'unseen' }
    // 距離は、画素の真ん中でなく、電球の点そのものから測る（点検の指摘で直した。20分の1ちょうどの所を、近いと数えるため）
    const blobs = nearBlobs(changed, w, h, cx, cy, near)
    for (const k of blobs) areas[k].notices.push(number)
    return blobs.size > 0 ? { number, verdict: 'changed', reason: 'near_change' } : { number, verdict: 'unchanged', reason: 'far' }
  })
  for (const area of areas) area.notices.sort((a, b) => a - b)
  return { areas, shift, judgements }
}

/** 点 (cx, cy) から距離 near までにある、変わった画素（画素の四角）の、かたまりの番号。点の周りの四角の中だけを見る */
function nearBlobs(changed: Int32Array, w: number, h: number, cx: number, cy: number, near: number): Set<number> {
  const found = new Set<number>()
  const x0 = Math.max(0, Math.floor(cx - near - 1))
  const x1 = Math.min(w - 1, Math.ceil(cx + near))
  const y0 = Math.max(0, Math.floor(cy - near - 1))
  const y1 = Math.min(h - 1, Math.ceil(cy + near))
  for (let y = y0; y <= y1; y++) {
    const dy = Math.max(y - cy, 0, cy - (y + 1))
    for (let x = x0; x <= x1; x++) {
      if (!changed[y * w + x]) continue
      const dx = Math.max(x - cx, 0, cx - (x + 1))
      if (Math.hypot(dx, dy) <= near) found.add(changed[y * w + x] - 1)
    }
  }
  return found
}
