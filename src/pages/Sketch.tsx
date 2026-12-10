import { memo } from 'react'
import type { Line } from '../../shared/notices.ts'
import { pointsAttr } from './review-lines.ts'
import styles from './sketch.module.css'

// ミニスペースの絵（決まり「ミニスペース」）。点は、ミニスペース（横4・縦3）の左上からの割合なので、
// どの大きさの四角に出しても、同じ形になる（カードと気づきの詳細では、ミニスペースを縮めた物として出す）

/** 絵の線1本。描き終えた線は変わらないので、なぞっている間に、作り直さない */
export const SketchLine = memo(function SketchLine({ line }: { line: Line }) {
  return (
    <polyline
      data-part="sketch-line"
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

/** 置いた気づきの絵を、横4・縦3の四角に出す。絵が無い時は、何も出さない */
export default function Sketch({ lines, label }: { lines: Line[]; label: string }) {
  if (lines.length === 0) return null
  return (
    <svg className={styles.sketch} data-part="sketch" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={label}>
      {lines.map((line, index) => (
        <SketchLine key={index} line={line} />
      ))}
    </svg>
  )
}
