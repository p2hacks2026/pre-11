import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import type { Notice } from '../api/places.ts'
import Bulb from './Bulb.tsx'
import { buildingShape, cityBuildings } from './night-city.ts'
import styles from './night-city.module.css'

// 夜の街（決まり「夜の街」）。レビューの場の下に、ビルと窓が出る。灯った窓を押すと、その気づきの詳細が重ねて出る。

type Props = {
  notices: Notice[]
  /** レビューの場の行き先（/review/:placeId） */
  placePath: string
  /** 案内役が運んでいる途中の気づきの番号。着くまで、その窓は灯らない */
  waiting?: number[]
}

export default function NightCity({ notices, placePath, waiting = [] }: Props) {
  return (
    <section className={styles.city} aria-label="夜の街" data-part="city">
      {cityBuildings(notices).map((windows, building) => {
        const shape = buildingShape(building)
        return (
        <div
          key={building}
          className={styles.building}
          data-part="building"
          data-roof={shape.roof}
          data-tone={shape.tone}
          style={{ '--cols': shape.cols, '--rise': `${shape.rise}px` } as CSSProperties}
        >
          {windows.map((number, index) =>
            number !== null && !waiting.includes(number) ? (
              <Link
                key={index}
                to={`${placePath}/detail/${number}`}
                className={`${styles.window} ${styles.lit}`}
                data-part="city-window"
                data-notice={number}
                aria-label={`気づき ${number}（解決した）を見る`}
              >
                <Bulb lit size={16} />
              </Link>
            ) : (
              <span key={index} className={styles.window} data-part="city-dark" data-waiting={number ?? undefined} />
            ),
          )}
        </div>
        )
      })}
    </section>
  )
}
