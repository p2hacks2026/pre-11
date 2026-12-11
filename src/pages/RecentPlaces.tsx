import { Link } from 'react-router'
import type { PlaceCounts } from '../api/places.ts'
import type { RecentPlace } from '../recent-places.ts'
import { reviewPath } from './new-place.ts'
import styles from './recent-places.module.css'

// 決まり「前に入った場」の一覧（はじめの画面）。受け取った物を出すだけ。
// 1行の中身（名前と2つの数）と、見た目（recent-places.module.css）を分けてある。

type Props = {
  places: RecentPlace[]
  /** はじめを開いた時に読んだ数。読んでいる間と、読めなかった時は null。読めたのに載っていない場は、もう無い */
  counts: Map<string, PlaceCounts> | null
  onRemove: (placeId: string) => void
}

export default function RecentPlaces({ places, counts, onRemove }: Props) {
  if (places.length === 0) return null
  return (
    <section className={styles.recent} aria-label="前に入った場" data-part="recent-places">
      <h2 className={styles.title}>前に入った場</h2>
      <ul className={styles.list}>
        {places.map(({ placeId, fileName, repo }) => {
          const found = counts?.get(placeId)
          const gone = counts !== null && !found
          return (
            <li key={placeId} className={styles.row} data-part="recent-place">
              {gone ? (
                <p className={styles.gone} data-part="recent-gone">
                  この場は、開けません
                </p>
              ) : (
                <Link to={reviewPath(placeId)} className={styles.enter} data-part="recent-enter">
                  <span className={styles.name} data-part="recent-name">
                    {repo && <span className={styles.repo}>{repo}</span>}
                    <span>{fileName}</span>
                  </span>
                  {found && (
                    <span className={styles.counts}>
                      <span data-part="recent-notice-count">気づき {found.open}</span>
                      <span data-part="recent-lit-count">灯った明かり {found.lit}</span>
                    </span>
                  )}
                </Link>
              )}
              <button
                type="button"
                className={styles.remove}
                aria-label={gone ? '外す（開けない場）' : `外す（${fileName}）`}
                data-part="recent-remove"
                onClick={() => onRemove(placeId)}
              >
                外す
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
