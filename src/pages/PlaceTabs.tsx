import { Link } from 'react-router'
import type { PlaceTab } from '../api/places.ts'
import { newPath, reviewPath } from './new-place.ts'
import styles from './place-tabs.module.css'

// 決まり「タブ」: レビューの場の、上の帯の下に並ぶタブ。タブ1つは場1つ。名前は、その場の1つ目の版のファイルの名前。
// 解決していない気づきの数を出す。今見ている場のタブは、目立つ見た目。押すと、その場のレビューの場に替わる。
// タブの右に「＋」（新しく始める画面へ。できた場が、今の場とつながる）。タブを閉じるボタンは、置かない。

type Props = {
  /** つながった場のタブ（作った順）。場を読んだ時の tabs。無い時（古い見本など）は、今の場の1つだけを出す */
  tabs: PlaceTab[] | undefined
  /** 今見ている場 */
  placeId: string
  /** tabs が無い時に出す、今の場の名前（1つ目の版のファイルの名前） */
  fileName?: string
}

export default function PlaceTabs({ tabs, placeId, fileName = '' }: Props) {
  const shown = tabs && tabs.length > 0 ? tabs : [{ placeId, fileName, open: 0 }]
  return (
    <nav className={styles.tabs} aria-label="タブ" data-part="tabs">
      {shown.map((tab) => {
        const current = tab.placeId === placeId
        return (
          <Link
            key={tab.placeId}
            to={reviewPath(tab.placeId)}
            className={current ? `${styles.tab} ${styles.current}` : styles.tab}
            aria-current={current ? 'page' : undefined}
            data-part="tab"
          >
            <span className={styles.name} data-part="tab-name">
              {tab.fileName}
            </span>
            <span className={styles.count} data-part="tab-count" aria-label={`解決していない気づき ${tab.open} 件`}>
              {`${tab.open} 件`}
            </span>
          </Link>
        )
      })}
      <Link to={newPath(placeId)} className={styles.plus} aria-label="画面を足す（新しく始める）" data-part="tab-plus">
        ＋
      </Link>
    </nav>
  )
}
