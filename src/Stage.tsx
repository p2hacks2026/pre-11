import type { ReactNode } from 'react'
import KurameRig from './KurameRig.tsx'
import styles from './stage.module.css'

// 画面「新しく始める」「GitHub から選ぶ」の、共通の枠（レイアウトの絵の並び）。
// 上に帯、夜の色の背景、中央に吹き出しの形の枠、その右に案内役（立ち絵。止まった絵は design/guide-full.png で、ブラウザでは動く立ち絵が重なる。KurameRig.tsx）。
// 帯の中身（メニューの印やロゴ）と、背景の街の絵は、仕様書に無いか、デザイナーの絵がまだ無いので、置かない。
export default function Stage({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.stage}>
      <div className={styles.bar} />
      <div className={styles.sky}>
        <section className={styles.bubble} aria-label={label}>
          {children}
        </section>
        <KurameRig className={styles.guide} alt="" width={848} height={1200} />
      </div>
    </div>
  )
}
