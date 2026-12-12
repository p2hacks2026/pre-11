import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react'
import face from '../../design/guide-face.png'
import { BUBBLE_MS, reducedMotion, SPARKLE_MS } from './motion.ts'
import styles from './solve-cheer.module.css'

// 解決にして、案内役が運び終え、窓が灯った時の、お祝い（決まり「夜の街」）。
// 窓の周りに、明かりの色の小さな星（きらきら）が 2 秒ほど出て消え、画面の下に、くらめちゃんの顔と「おめでとう！ 明かりが灯ったよ」の吹き出しが 3 秒ほど出て消える。
// きらきらは点滅させない（ゆっくり広がり、薄くなって消える。1 回だけ）。動きを減らす設定の時は、きらきらは出さず、吹き出しだけ。
// ほかの操作は止めない（どちらも、押せない膜。pointer-events: none）。

/** 窓1つの周りの星の数（6〜8） */
const STARS = 7

type Spot = { number: number; x: number; y: number }

/** 窓1つの周りの星。飛ぶ向き（ほぼ等間隔）と、遠さ、大きさを、星ごとに変える */
export function starStyles(number: number): CSSProperties[] {
  return Array.from({ length: STARS }, (_, index) => {
    const angle = (index / STARS) * Math.PI * 2 + (number % 3) * 0.3
    const far = 30 + (index % 3) * 8
    return { '--dx': `${Math.round(Math.cos(angle) * far)}px`, '--dy': `${Math.round(Math.sin(angle) * far)}px`, '--size': `${8 + (index % 3) * 3}px` } as CSSProperties
  })
}

export default function SolveCheer({ numbers, onEnd }: { numbers: number[]; onEnd: () => void }) {
  const [spots, setSpots] = useState<Spot[]>([])
  const [sparkling, setSparkling] = useState(!reducedMotion())
  // 灯った窓の真ん中（画面の上の px）を、出た時に1回だけ測る
  useLayoutEffect(() => {
    if (!sparkling) return
    setSpots(
      numbers.flatMap((number) => {
        const box = document.querySelector(`[data-part="city-window"][data-notice="${number}"]`)?.getBoundingClientRect()
        return box ? [{ number, x: box.left + box.width / 2, y: box.top + box.height / 2 }] : []
      }),
    )
    // 出た時に1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const stop = setTimeout(() => setSparkling(false), SPARKLE_MS)
    const end = setTimeout(onEnd, BUBBLE_MS)
    return () => {
      clearTimeout(stop)
      clearTimeout(end)
    }
    // 出た時に1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <>
      {sparkling &&
        spots.map((spot) => (
          <div key={spot.number} className={styles.sparkles} data-part="cheer-sparkles" aria-hidden="true" style={{ left: spot.x, top: spot.y }}>
            {starStyles(spot.number).map((style, index) => (
              <span key={index} className={styles.star} data-part="cheer-star" style={style} />
            ))}
          </div>
        ))}
      <div className={styles.bubble} data-part="cheer-bubble" role="status">
        <img src={face} alt="" width={40} height={40} />
        <p>おめでとう！ 明かりが灯ったよ</p>
      </div>
    </>
  )
}
