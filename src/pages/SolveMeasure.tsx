import { type CSSProperties, Fragment } from 'react'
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

const percent = (value: number) => `${Math.max(0, Math.min(100, value))}%`

/** 変わった所の枠と札。位置は、画面の中身の左上からの割合（%）。気づきがある所は、太い線。画面の端では、内側に描く（CSS） */
export function AreaFrames({ areas }: { areas: ChangedArea[] }) {
  return areas.map(({ box, reason, notices }, index) => {
    // 四角の左と上、右と下の余り
    const place = {
      '--x': percent(box.x),
      '--y': percent(box.y),
      '--r': percent(100 - box.x - box.width),
      '--b': percent(100 - box.y - box.height),
    } as CSSProperties
    const noticed = notices.length > 0
    return (
      <Fragment key={index}>
        <span className={styles.area} style={place} data-part="solve-area" data-reason={reason} data-noticed={noticed} />
        {areaLabels[reason] && (
          <b className={styles.label} style={place} data-part="solve-label" data-noticed={noticed}>
            {areaLabels[reason]}
          </b>
        )}
      </Fragment>
    )
  })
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
