import { useEffect, useRef } from 'react'
import carryOn from '../../design/guide-carry-on.png'
import { BulbMark } from './Bulb.tsx'
import { carryBounce, CITY_CARRY_MS, CITY_HOLD_MS, reducedMotion } from './motion.ts'
import styles from './night-city.module.css'

// 解決した後、案内役が、解決した電球を集めて、明かりの数へ運ぶ（決まり「解決した後」「案内役」）。着いたら onArrive（数が増える）、CITY_HOLD_MS 留まってから onDone（案内役が消える）。

const CARRY_MS = CITY_CARRY_MS
/** 電球を抱えた絵（design/guide-carry-on.png）の出す大きさ */
const GUIDE_SIZE = 96
/** 絵の中の、抱えた電球の真ん中（絵の中心からの px。絵の電球を、運ぶ電球の上に重ねる） */
const GUIDE_BULB = { x: -24, y: 13 }
/** 集め終わるまでの割合 */
const GATHERED = 0.45
/** 解決した電球1つと、レビューの場の上にあった所（画面の上の px） */
export type CarriedBulb = { number: number; x: number; y: number }

export default function CityCarry({ bulbs, onArrive, onDone }: { bulbs: CarriedBulb[]; onArrive: () => void; onDone: () => void }) {
  const whole = useRef<HTMLDivElement>(null)
  const guideBox = useRef<HTMLDivElement>(null)
  const carried = useRef<(HTMLDivElement | null)[]>([])
  const done = useRef(onDone)
  const arrive = useRef(onArrive)
  useEffect(() => {
    done.current = onDone
    arrive.current = onArrive
  })
  /** 運ばずに、すぐ数が増える */
  const skip = () => {
    arrive.current()
    done.current()
  }
  // 動きを減らす設定の時は、運ばずに、すぐ数が増える（決まり「案内役」）
  const reduced = reducedMotion()
  useEffect(() => {
    if (reduced) {
      skip()
      return
    }
    const guideElement = guideBox.current
    const destination = () => document.querySelector('[data-part="lit-count"]')
    if (!guideElement || typeof guideElement.animate !== 'function' || !destination()) {
      skip()
      return
    }
    let live = true
    let hold: ReturnType<typeof setTimeout> | undefined
    let frame = 0
    let animations: Animation[] = []
    const run = () => {
      const box = destination()?.getBoundingClientRect()
      if (!box) return skip()
      if (whole.current) whole.current.style.visibility = 'visible'
      const from = bulbs.map(({ x, y }) => ({ x, y }))
      const to = bulbs.map(() => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 }))
      const at = ({ x, y }: { x: number; y: number }) => `translate(${x}px, ${y}px) translate(-50%, -50%)`
      const beside = ({ x, y }: { x: number; y: number }) => ({ x: x - GUIDE_BULB.x, y: y - GUIDE_BULB.y })
      const timing = { duration: CARRY_MS, easing: 'ease-in-out', fill: 'forwards' } as const
      // 案内役は、電球を順に回ってから、明かりの数へ
      animations = [
        guideElement.animate(
          [
            ...from.map((point, index) => ({ transform: at(beside(point)), offset: from.length === 1 ? 0 : (GATHERED * index) / (from.length - 1) })),
            { transform: at(beside(from[from.length - 1])), offset: GATHERED },
            { transform: at(beside(to[to.length - 1])), offset: 1 },
          ],
          timing,
        ),
        ...from.flatMap((point, index) => {
          const element = carried.current[index]
          if (!element) return []
          return [
            element.animate(
              [
                { transform: at(point), offset: 0 },
                { transform: at(point), offset: GATHERED },
                { transform: at(to[index]), offset: 1 },
              ],
              timing,
            ),
          ]
        }),
        // 弾みながら進み、着く所で沈んで戻る（中の絵だけ。決まり「案内役」）
        ...[carryBounce(guideElement.querySelector('img'), CARRY_MS)].flatMap((one) => (one ? [one] : [])),
      ]
      Promise.all(animations.map((animation) => animation.finished))
        .then(() => {
          if (!live) return
          arrive.current()
          hold = setTimeout(() => live && done.current(), CITY_HOLD_MS)
        })
        .catch(() => {})
    }
    /** 運び始める。動かせなかった時は、運ばずに、すぐ数が増える */
    const start = () => {
      try {
        run()
      } catch {
        for (const animation of animations) animation.cancel()
        skip()
      }
    }
    frame = requestAnimationFrame(start)
    return () => {
      live = false
      cancelAnimationFrame(frame)
      clearTimeout(hold)
      for (const animation of animations) animation.cancel()
    }
  }, [bulbs, reduced])
  if (reduced) return null
  return (
    <div ref={whole} aria-hidden="true" data-part="city-carry" style={{ visibility: 'hidden' }}>
      {bulbs.map((bulb, index) => (
        <div
          key={bulb.number}
          ref={(element) => {
            carried.current[index] = element
          }}
          className={styles.carried}
          style={{ transform: `translate(${bulb.x}px, ${bulb.y}px) translate(-50%, -50%)` }}
        >
          <BulbMark lit size={36} />
        </div>
      ))}
      <div ref={guideBox} className={styles.guide} style={{ transform: `translate(${bulbs[0]?.x ?? 0}px, ${bulbs[0]?.y ?? 0}px)` }}>
        <img src={carryOn} alt="" width={GUIDE_SIZE} height={GUIDE_SIZE} />
      </div>
    </div>
  )
}
