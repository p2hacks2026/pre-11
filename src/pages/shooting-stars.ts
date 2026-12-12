// はじめの画面の夜空の、「!」の形の流れ星（決まり「見た目」）。1つずつ、速さ・長さ・濃さが違う。
// 決まった並びで作る（描き直しても、同じ星）。

export type ShootingStar = {
  /** 画面の左から（%）、上から（%） */
  left: number
  top: number
  /** 線の長さ（px） */
  length: number
  /** 流れきるまでの秒数（同じ道のりを流れるので、短いほど速い）。約 4〜15 秒 */
  seconds: number
  /** 流れの途中から始める（負の秒） */
  delay: number
  /** 濃さ */
  opacity: number
}

export const STAR_COUNT = 9

/** 同じ数を出し続ける乱数 */
function random(seed: number): () => number {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

export function shootingStars(count = STAR_COUNT): ShootingStar[] {
  const next = random(7)
  return Array.from({ length: count }, () => {
    const left = 15 + next() * 95
    const top = -20 + next() * 40
    const length = 30 + next() * 80
    const seconds = 4 + next() * next() * 11
    const delay = -next() * 20
    const opacity = 0.45 + next() * 0.45
    return { left, top, length, seconds, delay, opacity }
  })
}
