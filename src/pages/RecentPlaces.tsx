import { type CSSProperties, useEffect, useRef, useState } from 'react'
import type { RecentPlace } from '../recent-places.ts'
import {
  type CountsState,
  type PlaceInfo,
  buildingLook,
  emptyText,
  placeInfo,
  placeLabel,
  placeName,
  planBuilding,
  windowSize,
} from './recent-city.ts'
import styles from './recent-places.module.css'

// 決まり「前に入った場」の、はじめの画面の夜の街。覚えた場1つがビル1つ（新しい物が左）。
// 窓の数は、その場の気づきの数（灯った窓が先）。ビルを押すと、左の箱が、その場の箱に替わる（HomePage.tsx）。
// 計算は recent-city.ts にある。

type Props = {
  places: RecentPlace[]
  /** はじめを開いた時に読んだ数の様子 */
  counts: CountsState
  /** 選んでいるビル（場の番号）。無ければ null */
  selected: string | null
  onSelect: (placeId: string) => void
}

/** 画面の大きさ（窓の数を決める）。開いている間の大きさの変わり方にも付いてくる */
function useViewport() {
  const read = () => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  })
  const [view, setView] = useState(read)
  useEffect(() => {
    const onResize = () => setView(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return view
}

export default function RecentPlaces({ places, counts, selected, onSelect }: Props) {
  const town = useRef<HTMLElement>(null)
  const view = useViewport()

  // マウスの縦の車輪でも、街を横に送れる（横に送れる時だけ）
  useEffect(() => {
    const element = town.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      // 拡大・縮小（Ctrl）と、縦に並ぶ狭い画面（ページを縦に送れなくなる）では、奪わない。端に着いた後も奪わない
      if (event.ctrlKey || window.matchMedia?.('(width <= 720px)').matches) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || element.scrollWidth <= element.clientWidth) return
      const before = element.scrollLeft
      element.scrollLeft += event.deltaY
      if (element.scrollLeft !== before) event.preventDefault()
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [places.length])

  if (places.length === 0) return null

  return (
    // 横に送れる所は、キーボードで焦点を取れるようにして、矢印キーでも送れる
    <section ref={town} className={styles.town} aria-label="前に入った場" tabIndex={0} data-part="recent-places">
      {places.map((place) => (
        <Building key={place.placeId} place={place} info={placeInfo(counts, place.placeId)} view={view} pressed={selected === place.placeId} onSelect={onSelect} />
      ))}
    </section>
  )
}

function Building({ place, info, view, pressed, onSelect }: { place: RecentPlace; info: PlaceInfo; view: { width: number; height: number }; pressed: boolean; onSelect: (placeId: string) => void }) {
  const look = buildingLook(place.placeId)
  const counted = typeof info === 'object'
  const plan = counted ? planBuilding(info, look, view) : null
  const total = counted ? info.open + info.lit : 0
  const size = windowSize(look.cols, view.width)
  return (
    <button
      type="button"
      className={styles.tower}
      data-part="recent-building"
      data-place-id={place.placeId}
      data-cols={look.cols}
      data-state={counted ? 'counted' : info}
      aria-pressed={pressed}
      aria-label={placeLabel(place, info)}
      onClick={() => onSelect(place.placeId)}
      style={{ '--rise': `${plan?.rise ?? look.rise}px`, '--win': `${size}px`, '--cols': look.cols } as CSSProperties}
    >
      <span className={styles.name} data-part="recent-name">
        {placeName(place)}
      </span>
      {plan && total > 0 && (
        <span className={styles.windows} data-part="recent-windows" aria-hidden="true">
          {Array.from({ length: plan.lit }, (_, index) => (
            <span key={`l${index}`} className={styles.win} data-part="recent-window" data-state="lit" />
          ))}
          {Array.from({ length: plan.dark }, (_, index) => (
            <span key={`d${index}`} className={styles.win} data-part="recent-window" data-state="dark" />
          ))}
        </span>
      )}
      {plan && plan.more > 0 && (
        <span className={styles.more} data-part="recent-more" aria-hidden="true">
          ＋{plan.more}
        </span>
      )}
      {plan && total === 0 && (
        <span className={styles.none} data-part="recent-empty">
          {emptyText}
        </span>
      )}
    </button>
  )
}
