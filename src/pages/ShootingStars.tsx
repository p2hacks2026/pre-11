import type { CSSProperties } from 'react'
import { shootingStars } from './shooting-stars.ts'
import './shooting-stars.css'

// はじめの画面の夜空。地の下の青（#5576E6 まで）と、「!」の形の流れ星。
// 押せず、読み上げる道具にも伝えない。動きを減らす設定の端末では、止まったまま出る（CSS）。
const stars = shootingStars()

export default function ShootingStars() {
  return (
    <div className="home-sky" aria-hidden="true" data-part="sky">
      {stars.map((star, index) => (
        <span
          key={index}
          className="home-bang"
          data-part="shooting-star"
          style={
            {
              left: `${star.left.toFixed(1)}%`,
              top: `${star.top.toFixed(1)}%`,
              height: `${star.length.toFixed(0)}px`,
              '--seconds': `${star.seconds.toFixed(2)}s`,
              '--delay': `${star.delay.toFixed(2)}s`,
              '--strength': star.opacity.toFixed(2),
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
