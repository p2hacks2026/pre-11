// 端末が「動きを減らす」設定の時（決まり「案内役」。運ぶ動きを出さず、電球はすぐ出る。解決した後の窓も、すぐ灯る）

// 運ぶ動きと、お祝いの長さ（決まり「案内役」「夜の街」）。目で追える速さにする
/** 気づきを置く時に、電球を運ぶ長さ（1 秒以上） */
export const PLACE_CARRY_MS = 1200
/** 解決した電球を、夜の街へ運ぶ長さ（2 秒以上） */
export const CITY_CARRY_MS = 2200
/** 夜の街に着いた後、案内役が留まってから消えるまでの長さ（0.5 秒ほど） */
export const CITY_HOLD_MS = 500
/** 窓が灯った時の、きらきらの長さ（2 秒ほど） */
export const SPARKLE_MS = 2000
/** 窓が灯った時の、「おめでとう！」の吹き出しの長さ（3 秒ほど） */
export const BUBBLE_MS = 3000

/** 端末が動きを減らす設定（prefers-reduced-motion: reduce）か */
export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

/** 運ぶ絵の、弾みと沈み（決まり「案内役」。中の絵だけを動かす。外の移動とぶつけない）。
 * 弾みながら進み（上へ 10px ほどを 3 回と、小さい 1 回。体を少し前に傾ける）、着く所（最後の 1/4）で、体が沈んで戻る。
 * 長さは、外の移動と同じ（運ぶ速さと、運び終わる時は、そのまま）。動かせない環境（animate が無い）と、動きを減らす設定の時は、何もしない */
export function carryBounce(element: Element | null | undefined, duration: number): Animation | null {
  if (!element || typeof element.animate !== 'function' || reducedMotion()) return null
  const hop = (y: number, tilt: number) => `translateY(${y}px) rotate(${tilt}deg)`
  return element.animate(
    [
      { offset: 0, transform: hop(0, 0) },
      { offset: 0.1, transform: hop(-10, -5) },
      { offset: 0.2, transform: hop(0, -5) },
      { offset: 0.3, transform: hop(-10, -5) },
      { offset: 0.4, transform: hop(0, -5) },
      { offset: 0.5, transform: hop(-9, -5) },
      { offset: 0.6, transform: hop(0, -5) },
      { offset: 0.68, transform: hop(-6, -3) },
      { offset: 0.76, transform: 'translateY(0) rotate(0deg) scale(1)' },
      { offset: 0.84, transform: 'scale(1.13, 0.86)' },
      { offset: 0.92, transform: 'scale(0.95, 1.07)' },
      { offset: 1, transform: 'scale(1)' },
    ],
    { duration, easing: 'ease-in-out' },
  )
}
