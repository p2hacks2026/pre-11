import type { ReactNode } from 'react'
import styles from './card-tools.module.css'

/**
 * カードのボタンが並ぶ所（決まり「気づきのカード」）。主の色の帯で、2 段。
 * 上の段は、いつも出る（「たしかに」「返信」「描く」と、右の端の「ひろげる」「しまう」）。
 * 下の段は、直す人が使うボタン（「取り組む」「相談」「解決」「取り下げる」）で、「ひろげる」を押すと出る。しまっている間も、中身は残す（隠すだけ）。
 */
export default function CardTools({ className, top, more, bottom, moreOpen }: { className: string; top: ReactNode; more: ReactNode; bottom: ReactNode; moreOpen: boolean }) {
  return (
    <div className={className} data-part="card-tools">
      <div className={styles.rowTop} data-part="card-tools-top">
        {top}
        {more}
      </div>
      <div className={styles.rowBottom} data-part="card-tools-bottom" hidden={!moreOpen}>
        {bottom}
      </div>
    </div>
  )
}
