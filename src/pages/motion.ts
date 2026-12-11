// 端末が「動きを減らす」設定の時（決まり「案内役」。運ぶ動きを出さず、電球はすぐ出る。解決した後の窓も、すぐ灯る）

/** 端末が動きを減らす設定（prefers-reduced-motion: reduce）か */
export function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}
