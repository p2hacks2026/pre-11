import { memo } from 'react'
import { type Line, pointsAttr } from './review-lines.ts'

// 線1本（気づきの詳細で、6版の気づきの線と、答えの線を出す）。描き終えた線は変わらないので、なぞっている間に、作り直さない
export const DrawnLine = memo(function DrawnLine({ line }: { line: Line }) {
  return (
    <polyline
      data-part="line"
      points={pointsAttr(line.points)}
      fill="none"
      stroke={line.color}
      strokeWidth={line.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
    />
  )
})
