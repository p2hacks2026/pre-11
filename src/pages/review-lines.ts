// レビューの場の、画面の上の線（決まり「線の描き方」）。

/** 点。版の画面の左上からの、幅と高さの割合（%）。どの端末でも、画面の中身の同じ所に重なる */
export type Point = [x: number, y: number]

/** 線1本。色と太さは、描いた時の物を持つ（後から色や太さを変えても、前の線は変わらない） */
export type Line = {
  color: string
  /** 太さ（画面の上での px） */
  width: number
  points: Point[]
}

type Box = { left: number; top: number; width: number; height: number }

const clamp = (value: number) => Math.min(100, Math.max(0, value))
const round = (value: number) => Math.round(value * 100) / 100

/** 指やマウスの位置を、版の画面の中の点に直す。画面の外は、端に寄せる */
export function toPoint(clientX: number, clientY: number, box: Box): Point {
  if (box.width <= 0 || box.height <= 0) return [0, 0]
  return [round(clamp(((clientX - box.left) / box.width) * 100)), round(clamp(((clientY - box.top) / box.height) * 100))]
}

/** 線に、点を1つ足す。直前の点と同じ時は、足さない */
export function addPoint(line: Line, point: Point): Line {
  const last = line.points[line.points.length - 1]
  if (last && last[0] === point[0] && last[1] === point[1]) return line
  return { ...line, points: [...line.points, point] }
}

/** 線として残すか。なぞらずに、押しただけの物（点が1つ）は、線にしない */
export function isLine(line: Line): boolean {
  return line.points.length >= 2
}

/** SVG の polyline の points に入れる形 */
export function pointsAttr(points: Point[]): string {
  return points.map(([x, y]) => `${x},${y}`).join(' ')
}

/** ペン（色と太さ） */
export type Pen = { color: string; width: number }

/** 今なぞっている途中の線。captured は、指が画面の外へ出ても、続きを受け取れるか */
export type Stroke = { pointerId: number; captured: boolean; line: Line }

/** 版の画面の上の、線の状態。lines は、描き終えた線（置く前）。stroke は、今なぞっている線（無ければ null） */
export type Drawing = { lines: Line[]; stroke: Stroke | null }

/** 何も描いていない状態 */
export const noDrawing: Drawing = { lines: [], stroke: null }

/** 版の画面の上で起きた事。pointerId は、指やマウスの番号。point は、その時の位置 */
export type DrawEvent =
  /** 押した。mainButton は、マウスの左のボタン（指とペンは、いつも true）。onMark は、「!」の印の上か */
  | { type: 'down'; pointerId: number; point: Point; pen: Pen; canDraw: boolean; mainButton: boolean; onMark: boolean }
  /** 画面の外での続きを、受け取れない事が分かった */
  | { type: 'captureFailed'; pointerId: number }
  /** なぞった */
  | { type: 'move'; pointerId: number; point: Point }
  /** 離した */
  | { type: 'up'; pointerId: number; point: Point }
  /** 画面の外へ出た */
  | { type: 'leave'; pointerId: number; point: Point }
  /** ブラウザが、なぞるのをやめさせた（2本の指で広げ始めた時など） */
  | { type: 'cancel'; pointerId: number }

/** 描けるか。場を読んでいる間と、版の画像が出るまでは、描けない（画像が出る前と後で、画面の形が変わり、線の位置がずれるため） */
export function canDrawOn(loading: boolean, imageUrl: string | undefined, shownImage: string): boolean {
  return !loading && (imageUrl === undefined || shownImage === imageUrl)
}

/** 線を1本、描き終える。離した所までを線にする。押しただけの物は、線にしない */
function finish(state: Drawing, stroke: Stroke, point: Point): Drawing {
  const line = addPoint(stroke.line, point)
  return { lines: isLine(line) ? [...state.lines, line] : state.lines, stroke: null }
}

/** 起きた事を受けて、線の次の状態を返す。変わらない時は、同じ物を返す */
export function draw(state: Drawing, event: DrawEvent): Drawing {
  const stroke = state.stroke
  if (event.type === 'down') {
    // 1本ずつ描く（2本目の指は、線にしない）。印を押した時は、線を描かない（気づきの詳細へ進む）
    if (stroke || !event.canDraw || !event.mainButton || event.onMark) return state
    return { ...state, stroke: { pointerId: event.pointerId, captured: true, line: { ...event.pen, points: [event.point] } } }
  }
  // なぞっている指のほかは、線に関わらない
  if (!stroke || stroke.pointerId !== event.pointerId) return state
  switch (event.type) {
    case 'captureFailed':
      return { ...state, stroke: { ...stroke, captured: false } }
    case 'move': {
      const line = addPoint(stroke.line, event.point)
      return line === stroke.line ? state : { ...state, stroke: { ...stroke, line } }
    }
    case 'up':
      return finish(state, stroke, event.point)
    case 'leave':
      // 続きを受け取れていない時は、画面の外で離しても分からないので、出た所で線を終える
      return stroke.captured ? state : finish(state, stroke, event.point)
    case 'cancel':
      // 途中でやめた線は、残さない
      return { ...state, stroke: null }
  }
}
