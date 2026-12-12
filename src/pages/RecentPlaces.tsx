import { type CSSProperties, type FocusEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { PlaceCounts } from '../api/places.ts'
import type { RecentPlace } from '../recent-places.ts'
import { BulbMark } from './Bulb.tsx'
import { reviewPath } from './new-place.ts'
import nightStyles from './night-city.module.css'
import { goneText, placeName, recentBuildings, tagShift, tagSide, windowLabel, windowState } from './recent-city.ts'
import styles from './recent-places.module.css'

// 決まり「前に入った場」の、はじめの画面の夜のビル群。覚えた場1つが窓1つ（新しい物が先、左上から）。
// 窓にカーソルを合わせる・キーボードで選ぶ・1回押す（カーソルの無い端末）と、そのそばに札が出る。
// 札が出ている窓を押すか、札の「開く」を押すと、その場へ。計算は recent-city.ts にある。

type Props = {
  places: RecentPlace[]
  /** はじめを開いた時に読んだ数。読んでいる間と、読めなかった時は null。読めたのに載っていない場は、もう無い */
  counts: Map<string, PlaceCounts> | null
  onRemove: (placeId: string) => void
}

export default function RecentPlaces({ places, counts, onRemove }: Props) {
  const navigate = useNavigate()
  // 札が出ている窓（場の番号）。出ているのは、いつも1つだけ
  const [shown, setShown] = useState<string | null>(null)
  // 指かマウスで押して動いた焦点の時は、焦点だけで札を出さない（1回目の押しは「札を出す」で、「入る」ではない）
  const byPointer = useRef(false)
  const section = useRef<HTMLElement>(null)

  // キーを押したら、焦点は、キーボードで動かした物（札を出す）。「外す」で窓が消えた後でも、印が残らないように、ここで戻す
  useEffect(() => {
    const onKey = () => {
      byPointer.current = false
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (shown === null) return
    // 札の外を押した時と、Escape を押した時に、札を消す
    const onDown = (event: globalThis.PointerEvent) => {
      const slot = event.target instanceof Element ? event.target.closest('[data-part="recent-place"]') : null
      if (slot?.getAttribute('data-place-id') !== shown) setShown(null)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setShown(null)
      // 札の中に焦点があった時は、札が消えても焦点を失わないように、窓に戻す（焦点だけでは、札を出し直さない）
      const slot = document.querySelector(`[data-part="recent-place"][data-place-id="${CSS.escape(shown)}"]`)
      if (slot?.contains(document.activeElement)) {
        byPointer.current = true
        slot.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [shown])

  if (places.length === 0) return null

  const hide = (placeId: string) => setShown((now) => (now === placeId ? null : now))
  const hover = (placeId: string) => (event: PointerEvent) => {
    if (event.pointerType !== 'touch') setShown(placeId)
  }
  const leave = (placeId: string) => (event: PointerEvent) => {
    if (event.pointerType !== 'touch') hide(placeId)
  }
  const focus = (placeId: string) => () => {
    if (!byPointer.current) setShown(placeId)
  }
  const blur = (placeId: string) => (event: FocusEvent<HTMLElement>) => {
    // 焦点の印（byPointer）は、ここでは戻さない（Escape で窓に焦点を戻す時に、その焦点で札を出し直さないため）。次のキー操作で戻る
    if (!event.currentTarget.contains(event.relatedTarget)) hide(placeId)
  }

  return (
    <section ref={section} className={styles.recent} aria-label="前に入った場" tabIndex={-1} data-part="recent-places">
      <p className={styles.caption}>前に入った場</p>
      <div className={styles.city}>
        {recentBuildings(places).map(({ shape, cols, places: inside }, building) => (
          <div
            key={building}
            className={`${nightStyles.building} ${inside.some((place) => place.placeId === shown) ? styles.active : ''}`}
            role="list"
            data-part="recent-building"
            data-roof={shape.roof}
            data-tone={shape.tone}
            style={{ '--cols': cols, '--rise': `${shape.rise}px` } as CSSProperties}
          >
            {inside.map((place) => {
              const { placeId } = place
              const state = windowState(counts, placeId)
              const open = shown === placeId
              return (
                <div
                  key={placeId}
                  className={styles.place}
                  role="listitem"
                  data-part="recent-place"
                  data-place-id={placeId}
                  onPointerEnter={hover(placeId)}
                  onPointerLeave={leave(placeId)}
                  onPointerDown={() => {
                    byPointer.current = true
                  }}
                  onFocus={focus(placeId)}
                  onBlur={blur(placeId)}
                >
                  <button
                    type="button"
                    className={styles.window}
                    data-part="recent-window"
                    data-state={state}
                    aria-label={windowLabel(place, counts)}
                    aria-expanded={open}
                    onClick={() => {
                      byPointer.current = false
                      // 札が出ている窓を押すと入る。出ていない窓（指の1回目）は、札を出す。無くなった場には入れない
                      if (open && state !== 'gone') navigate(reviewPath(placeId))
                      else setShown(placeId)
                    }}
                  >
                    {/* 窓の中の電球の印（決まり「電球の絵」）。灯った窓は灯った絵、灯らない窓と、無くなった場の窓は消えた絵 */}
                    <BulbMark lit={state === 'lit'} size={18} />
                  </button>
                  {open && (
                    <PlaceTag
                      place={place}
                      counts={counts}
                      onRemove={() => {
                        // 窓が消えると焦点を失うので、隣の窓（無ければ、一覧の枠）へ移す（その窓の札は、出さない）
                        const all = [...(section.current?.querySelectorAll<HTMLElement>('[data-part="recent-window"]') ?? [])]
                        const at = all.findIndex((one) => one.closest('[data-part="recent-place"]')?.getAttribute('data-place-id') === placeId)
                        byPointer.current = true
                        ;(all[at + 1] ?? all[at - 1] ?? section.current)?.focus()
                        setShown(null)
                        onRemove(placeId)
                      }}
                    />
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}

/** 窓のそばに出る札。場の名前、解決していない気づきの数、灯った明かりの数、「開く」「外す」。無くなった場は、名前の代わりに文を出す */
export function PlaceTag({ place, counts, onRemove }: { place: RecentPlace; counts: Map<string, PlaceCounts> | null; onRemove: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const found = counts?.get(place.placeId)
  const gone = counts !== null && !found

  // 画面の横にはみ出さないように寄せる（幅 375 でも）。下に収まらない時は、窓の上に出す
  useLayoutEffect(() => {
    const tag = ref.current
    const slot = tag?.parentElement
    if (!tag || !slot) return
    tag.style.setProperty('--shift', '0px')
    tag.removeAttribute('data-side')
    const { left, right, height } = tag.getBoundingClientRect()
    tag.style.setProperty('--shift', `${tagShift(left, right, document.documentElement.clientWidth)}px`)
    const box = slot.getBoundingClientRect()
    tag.setAttribute('data-side', tagSide(box.top, box.bottom, height, document.documentElement.clientHeight))
  }, [counts, place.placeId])

  return (
    <div ref={ref} className={styles.tag} data-part="recent-tag">
      <div className={styles.tagBody} role="group" aria-label={gone ? goneText : placeName(place)}>
        {gone ? (
          <p className={styles.gone} data-part="recent-gone">
            {goneText}
          </p>
        ) : (
          <>
            <p className={styles.name} data-part="recent-name">
              {place.repo && <span className={styles.repo}>{place.repo}</span>}
              <span>{place.fileName}</span>
            </p>
            {found && (
              <p className={styles.counts}>
                <span data-part="recent-notice-count">解決していない気づき {found.open}</span>
                <span data-part="recent-lit-count">灯った明かり {found.lit}</span>
              </p>
            )}
          </>
        )}
        <div className={styles.actions}>
          {!gone && (
            <Link to={reviewPath(place.placeId)} className={styles.enter} data-part="recent-enter">
              開く
            </Link>
          )}
          <button type="button" className={styles.remove} data-part="recent-remove" onClick={onRemove}>
            外す
          </button>
        </div>
      </div>
    </div>
  )
}
