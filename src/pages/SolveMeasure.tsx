import type { ChangedArea } from '../../shared/candidates.ts'
import { type Measure, SWEEP_MS, areaLabels, noteLines } from './solve-measure.ts'
import styles from './solve-measure.module.css'

// 決まり「測っている所」の、画面に出る物: なぞる線、変わった所の枠と札、下の文。どれも見せるだけで、押しても何も起きない。

/** 修正後の画面の、見えている所を、上から下へ1回なぞる線 */
export function Sweep() {
  return (
    <div className={styles.sweepArea} aria-hidden="true">
      <span className={styles.sweep} style={{ animationDuration: `${SWEEP_MS}ms` }} data-part="solve-sweep" />
    </div>
  )
}

/** 変わった所の枠。位置は、画面の中身の左上からの割合（%）。気づきがある所は、太い線 */
export function AreaFrames({ areas }: { areas: ChangedArea[] }) {
  return areas.map(({ box, reason, notices }, index) => (
    <span
      key={index}
      className={styles.area}
      style={{ left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%`, height: `${box.height}%` }}
      data-part="solve-area"
      data-reason={reason}
      data-noticed={notices.length > 0}
    >
      {areaLabels[reason] && (
        // 画面の上の端と右の端では、札が切れないように、内側へ寄せる
        <b className={styles.label} data-below={box.y < 4} data-right={box.x > 50}>
          {areaLabels[reason]}
        </b>
      )}
    </span>
  ))
}

/** 画面の下の文 */
export function MeasureNote({ measure }: { measure: Measure }) {
  return (
    <div className={styles.note} role="status" data-part="solve-measure" data-state={measure.state}>
      {noteLines(measure).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  )
}
