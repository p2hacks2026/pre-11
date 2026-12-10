import type { Layout, Part } from './layout.ts'
import type { Line, Point } from './notices.ts'

// 気づきが、新しい版に付いてくるかと、付いてきた先（決まり「気づきが付いてくる」）。
// 画面と切り離した、入力と出力だけの計算。Worker が、版を足した時に使う。
//
// 決まりの文（仕様書 docs/spec.md の文そのまま）:
//   決まり「気づきが付いてくる」:
//     新しい版ができた時（「直した画面を足す」でも、「最新を取り込む」でも）、それまでのいちばん新しい版に出ていて、
//     明かりが消えている気づきは、新しい版にも出る。HTML の版では、気づきは、線を描いた所にある部品（ボタン、文字、画像など）に
//     結び付いていて、新しい版でその部品が別の場所に動いていたら、線と印は、形を変えずに、動いた先に出る。
//     その部品が新しい版に無い時は、付いてこず、前の版にだけ残る。明かりが点いた気づきは、付いてこず、前の版に残る。
//     （中略）線で囲んだ時は、囲みの中の部品に結び付く。画像の版では、気づきは、新しい画像の、左上からの幅と高さの割合が
//     同じ所に出る（画像の大きさが違っても、割合で合わせる）。
//   まだ決めていないこと（仮の答え）:
//     新しい版で、同じ部品を決める方法: 部品の種類と、中の文字が同じ物を、同じ部品とする。2つ以上ある時は、元の場所にいちばん近い物
//     気づきを、どの部品に結び付けるか（HTML の版）: 気づき1つは、部品1つに結び付く。線の全部を囲む四角の、真ん中にいちばん近い部品。
//       部品が無い所（背景だけ）に描いた気づきは、画像の版と同じに、新しい版の、左上からの幅と高さの割合が同じ所に出る
//     画像の版と HTML の版が、続いた時: 前の版と新しい版で、種類が違う時（画像の次に HTML、HTML の次に画像）は、
//       気づきは、新しい版の、左上からの幅と高さの割合が同じ所に出る
//
// 文を、計算にした時の決め（結果を見る前に決めた物。変えた時は、PR に書く）:
//   - 線の位置は、版の画面（HTML の版では、中身の高さいっぱいの層）の左上からの割合（%）。部品の地図は CSS の px。
//     割合から px へは、地図の幅と高さを掛けて直す
//   - 「線の全部を囲む四角」は、線の全部の点を囲む、いちばん小さい四角（線の太さは入れない）
//   - 「線を描いた所にある部品」は、四角と重なる部品（辺が触れるだけも、重なると数える）。重なる部品が無い時が「背景だけ」
//   - 「真ん中にいちばん近い」は、四角の真ん中の点から、部品の四角までの距離（真ん中が部品の中にある時は 0）が、いちばん小さい物。
//     同じ距離の時は、面積が小さい物（入れ子の時は、内側の部品）。それも同じ時は、地図の中で先の物（文書の順）
//   - 「元の場所にいちばん近い」は、前の版の部品の真ん中と、新しい版の部品の真ん中の距離が、いちばん小さい物。
//     同じ距離の時は、地図の中で先の物
//   - 「動いた先」は、部品の真ん中が動いた分（px）だけ、線の全部を、形を変えずに動かした所
//   - 前の版か新しい版の、部品の地図が無い時（測れなかった版と、測る前に作った版）は、部品が分からないので、割合が同じ所に出す
//   - 付いてきた気づきは、次の版でも、付いてきた先の部品（または「背景だけ」）に結び付いたまま。線から部品を決め直さない
//     （点検の指摘で足した決め。決め直すと、付いてきた先で線の下に別の小さい部品が増えた時に、結び付く部品が替わるため）。
//     結び付いた部品が分からない時（割合が同じ所に出した後）だけ、その版の上の線から決める
//
// 入力と出力:
//   followNotice(prev: VersionShape, next: VersionShape, notice: { lines: Line[]; fixed: boolean; anchor?: Part | null }): FollowResult
//     prev は、それまでのいちばん新しい版。next は、新しい版。notice.lines は、prev の上での線（割合）
//     notice.anchor は、prev の上で結び付いている部品（null は「背景だけ」。無い時は、線から決める）
//     付いてくる時は { followed: true, move, anchor }。move は、prev の上の割合 → next の上の割合 に直す形。
//       anchor は、next の上で結び付いた部品（null は「背景だけ」。部品が分からない時は無い）
//     付いてこない時は { followed: false }

/** 線を動かす形。割合（%）の点 (x, y) を、(x × sx + tx, y × sy + ty) へ動かす */
export type Move = { sx: number; sy: number; tx: number; ty: number }

/** 動かさない形（割合が同じ所） */
export const stay: Move = { sx: 1, sy: 1, tx: 0, ty: 0 }

/** 版の形。kind は 'image' か 'html'。layout は、HTML の版の部品の地図（無い時は null） */
export type VersionShape = { kind: string; layout: Layout | null }

/** 付いてくるか。付いてくる時は、線を動かす形と、新しい版の上で結び付いた部品（null は背景だけ、無い時は分からない） */
export type FollowResult = { followed: true; move: Move; anchor?: Part | null } | { followed: false }

export function movePoint([x, y]: Point, move: Move): Point {
  return [x * move.sx + move.tx, y * move.sy + move.ty]
}

/** 線の全部を、形のまま動かす（色と太さは変えない） */
export function moveLines(lines: Line[], move: Move): Line[] {
  return lines.map((line) => ({ ...line, points: line.points.map((point) => movePoint(point, move)) }))
}

/** first で動かした後に、then で動かす形 */
export function composeMoves(first: Move, then: Move): Move {
  return { sx: first.sx * then.sx, sy: first.sy * then.sy, tx: first.tx * then.sx + then.tx, ty: first.ty * then.sy + then.ty }
}

/** 逆に動かす形（sx と sy は 0 でない物だけ） */
export function invertMove(move: Move): Move {
  return { sx: 1 / move.sx, sy: 1 / move.sy, tx: -move.tx / move.sx, ty: -move.ty / move.sy }
}

type Box = { left: number; top: number; right: number; bottom: number }

/** 線の全部の点を囲む、いちばん小さい四角（地図の px） */
function boxOf(lines: Line[], layout: Layout): Box | null {
  // 点がとても多い線でも動くように、Math.min(...) に全部を渡さず、1つずつ見る
  let box: Box | null = null
  for (const line of lines) {
    for (const [x, y] of line.points) {
      const px = (x * layout.width) / 100
      const py = (y * layout.height) / 100
      box = box
        ? { left: Math.min(box.left, px), top: Math.min(box.top, py), right: Math.max(box.right, px), bottom: Math.max(box.bottom, py) }
        : { left: px, top: py, right: px, bottom: py }
    }
  }
  return box
}

const centerOf = (part: Part): Point => [part.x + part.w / 2, part.y + part.h / 2]

/** 点から、部品の四角までの距離。点が四角の中にある時は 0 */
function distanceToPart([x, y]: Point, part: Part): number {
  const dx = Math.max(part.x - x, 0, x - (part.x + part.w))
  const dy = Math.max(part.y - y, 0, y - (part.y + part.h))
  return Math.hypot(dx, dy)
}

/**
 * 気づきを結び付ける部品（仮の答え「気づきを、どの部品に結び付けるか」）。
 * 線の全部を囲む四角と重なる部品のうち、四角の真ん中にいちばん近い物。重なる部品が無い時（背景だけ）は null
 */
export function anchorPart(layout: Layout, lines: Line[]): Part | null {
  const box = boxOf(lines, layout)
  if (!box) return null
  const center: Point = [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
  let best: { part: Part; distance: number; area: number } | null = null
  for (const part of layout.parts) {
    const overlaps = part.x <= box.right && part.x + part.w >= box.left && part.y <= box.bottom && part.y + part.h >= box.top
    if (!overlaps) continue
    const distance = distanceToPart(center, part)
    const area = part.w * part.h
    if (!best || distance < best.distance || (distance === best.distance && area < best.area)) best = { part, distance, area }
  }
  return best?.part ?? null
}

/**
 * 新しい版で、同じ部品（仮の答え「新しい版で、同じ部品を決める方法」）。
 * 種類と中の文字が同じ部品のうち、元の場所にいちばん近い物。無い時は null
 */
export function samePart(part: Part, next: Layout): Part | null {
  const [cx, cy] = centerOf(part)
  let best: { part: Part; distance: number } | null = null
  for (const candidate of next.parts) {
    if (candidate.tag !== part.tag || candidate.text !== part.text) continue
    const [nx, ny] = centerOf(candidate)
    const distance = Math.hypot(nx - cx, ny - cy)
    if (!best || distance < best.distance) best = { part: candidate, distance }
  }
  return best?.part ?? null
}

/** 割合が同じ所に出す形。HTML から HTML でも、地図の幅と高さで割合を合わせるので、動かさない形と同じ */
const sameRatio = (): FollowResult => ({ followed: true, move: stay })

/** 気づきが、新しい版に付いてくるか（入力と出力は、このファイルの頭のとおり） */
export function followNotice(prev: VersionShape, next: VersionShape, notice: { lines: Line[]; fixed: boolean; anchor?: Part | null }): FollowResult {
  // 「直す!」が付いた気づきは、付いてこず、前の版に残る（決まり「気づきが付いてくる」）
  if (notice.fixed) return { followed: false }
  // 画像の版と、種類が違う時は、割合が同じ所
  if (prev.kind !== 'html' || next.kind !== 'html') return sameRatio()
  // 部品の地図が無い時は、部品が分からないので、割合が同じ所
  if (!prev.layout || !next.layout) return sameRatio()
  // 結び付いた部品が分かっている時は、それを使う。分からない時は、線から決める
  const part = notice.anchor !== undefined ? notice.anchor : anchorPart(prev.layout, notice.lines)
  // 部品が無い所（背景だけ）に描いた気づきは、割合が同じ所。次の版でも、背景だけのまま
  if (!part) return { followed: true, move: stay, anchor: null }
  const moved = samePart(part, next.layout)
  // 結び付いた部品が、新しい版に無い時は、付いてこない
  if (!moved) return { followed: false }
  // 部品の真ん中が動いた分だけ、形を変えずに動かす。割合は、前の版の地図の大きさ → 新しい版の地図の大きさ で直す
  const [ox, oy] = centerOf(part)
  const [nx, ny] = centerOf(moved)
  const { width: w1, height: h1 } = prev.layout
  const { width: w2, height: h2 } = next.layout
  return { followed: true, move: { sx: w1 / w2, sy: h1 / h2, tx: ((nx - ox) / w2) * 100, ty: ((ny - oy) / h2) * 100 }, anchor: moved }
}
