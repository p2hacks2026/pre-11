import { Link } from 'react-router'
import type { RecentPlace } from '../recent-places.ts'
import { type PlaceInfo, failedText, goneText, placeName } from './recent-city.ts'
import { reviewPath } from './new-place.ts'
import styles from './place-box.module.css'

// 決まり「前に入った場」の、ビルを選んだ時に、はじめの画面の左側に出る、その場の箱。
// 名前（切らずに全部。折り返す）、2つの数、「途中の場を開く」「外す」「×」。
// 数を読んでいる間は数を出さない。読めなかった時は、数の所に文を出す（「途中の場を開く」は使える）。
// 無いと分かった場は、名前の代わりに「この場は、開けません」を出す（数と「途中の場を開く」は出ない）。

type Props = { place: RecentPlace; info: PlaceInfo; onClose: () => void; onRemove: () => void }

export default function PlaceBox({ place, info, onClose, onRemove }: Props) {
  const gone = info === 'gone'
  return (
    <section className={styles.box} tabIndex={-1} data-part="place-box" data-place-id={place.placeId} aria-label={gone ? goneText : placeName(place)}>
      <button type="button" className={styles.close} data-part="place-close" aria-label="閉じる" onClick={onClose}>
        ×
      </button>
      <h2 className={styles.title} data-part="place-name">
        {gone ? goneText : placeName(place)}
      </h2>
      {typeof info === 'object' && (
        <dl className={styles.counts}>
          <div>
            <dt>未解決の気づき：</dt>
            <dd data-part="place-open-count">{info.open}</dd>
          </div>
          <div>
            <dt>解決した気づき：</dt>
            <dd data-part="place-lit-count">{info.lit}</dd>
          </div>
        </dl>
      )}
      {info === 'failed' && (
        <p className={styles.failed} data-part="place-failed">
          {failedText}
        </p>
      )}
      <div className={styles.actions}>
        {!gone && (
          <Link to={reviewPath(place.placeId)} className={styles.enter} data-part="place-enter">
            途中の場を開く
          </Link>
        )}
        <button type="button" className={styles.remove} data-part="place-remove" onClick={onRemove}>
          外す
        </button>
      </div>
    </section>
  )
}
