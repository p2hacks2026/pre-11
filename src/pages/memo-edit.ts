import type { Line, Point } from '../../shared/notices.ts'
import { viewWidth } from './mini-memo.ts'

export function inside([x, y]: Point, polygon: Point[]) {
  let hit = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i]
    const [c, d] = polygon[j]
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) hit = !hit
  }
  return hit
}

export function selectLines(lines: Line[], polygon: Point[]) {
  return lines.flatMap(({ points, image }, index) => {
    const [a, b] = points
    const hit = image ? inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], polygon)
      : points.some(point => inside(point, polygon))
    return hit ? [index] : []
  })
}

export function translate(lines: Line[], selection: number[], dx: number, dy: number) {
  const selected = new Set(selection)
  for (const index of selected) {
    for (const [x, y] of lines[index].points) {
      dx = Math.max(-x, Math.min(100 - x, dx))
      dy = Math.max(-y, Math.min(100 - y, dy))
    }
  }
  return lines.map((line, i) => selected.has(i)
    ? { ...line, points: line.points.map(([x, y]): Point => [x + dx, y + dy]) }
    : line)
}

// shared/notices.ts の投稿できる線幅の上限に合わせる。
const maxLineWidth = 50
const epsilon = 1e-10

// 線の丸い端も含めた範囲。座標は縦横とも 0〜100 で、実際の紙は横 4・縦 3。
export function selectionSize(lines: Line[], selection: number[]) {
  if (!selection.length) return null
  let left = 100, top = 100, right = 0, bottom = 0, widest = 0
  for (const index of selection) {
    const { points, width, image } = lines[index]
    const radius = image ? 0 : viewWidth(width) / 2
    if (!image) widest = Math.max(widest, width)
    for (const [x, y] of points) {
      left = Math.min(left, x - radius)
      right = Math.max(right, x + radius)
      top = Math.min(top, y - radius / .75)
      bottom = Math.max(bottom, y + radius / .75)
    }
  }
  const width = right - left
  const height = bottom - top
  // 長辺が紙の 2% 未満にならないようにする。
  const span = Math.max(width, height)
  const min = 2 / span
  const max = Math.min(100 / span, widest ? maxLineWidth / widest : Infinity)
  return {
    x: (left + right) / 2, y: (top + bottom) / 2, width, height,
    minScale: min < 1 - epsilon ? min : 1,
    maxScale: max > 1 + epsilon ? max : 1,
  }
}

// 選択全体を同じ倍率で伸縮し、端にぶつかる時だけ中心を内側に寄せる。
export function resizeSelection(lines: Line[], selection: number[], factor: number) {
  const box = selectionSize(lines, selection)
  if (!box || !Number.isFinite(factor) || factor <= 0) return lines
  const scale = Math.max(box.minScale, Math.min(box.maxScale, factor))
  if (scale === 1) return lines

  function axis(center: number, size: number) {
    const half = size * scale / 2
    const next = Math.max(half, Math.min(100 - half, center))
    // 端での浮動小数点の誤差も、投稿できる範囲に収める。
    return (point: number) => Math.max(0, Math.min(100, next + (point - center) * scale))
  }
  const x = axis(box.x, box.width)
  const y = axis(box.y, box.height)
  const selected = new Set(selection)
  return lines.map((line, index) => selected.has(index) ? {
    ...line,
    width: line.image ? line.width : Math.min(maxLineWidth, line.width * scale),
    points: line.points.map(([px, py]): Point => [x(px), y(py)]),
  } : line)
}

export async function imageLine(file: File): Promise<Line> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 16 * 1024 * 1024) throw Error()
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(320 / bitmap.width, 240 / bitmap.height)
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error()
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const w = canvas.width / 10
    const h = canvas.height / 7.5
    return { image: canvas.toDataURL('image/png'), color: '#000000', width: 1, points: [[50-w, 50-h], [50+w, 50+h]] }
  } finally {
    bitmap.close()
  }
}
