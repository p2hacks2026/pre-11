import type { Line, Point } from '../../shared/notices.ts'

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
