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
