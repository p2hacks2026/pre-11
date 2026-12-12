import type { ReactNode } from 'react'
import styles from './card-tools.module.css'

/**
 * カードのボタンが並ぶ所（決まり「気づきのカード」）。2 段に分ける。
 * 上の段は、見る人が使うボタン（「たしかに」「返信」「描く」「相談」）、下の段は、直す人が使うボタン（「取り組む」「解決」「取り下げる」）。
 * 段の間は、細い線で分ける。幅が狭い時は、それぞれの段の中で折り返す。
 */
export default function CardTools({ className, top, bottom }: { className: string; top: ReactNode; bottom: ReactNode }) {
  return (
    <div className={className} data-part="card-tools">
      <div className={styles.row} data-part="card-tools-top">
        {top}
      </div>
      <div className={`${styles.row} ${styles.bottom}`} data-part="card-tools-bottom">
        {bottom}
      </div>
    </div>
  )
}
