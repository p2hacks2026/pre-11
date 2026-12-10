// 電球の絵（決まり「明かり」と、「まだ決めていないこと」の仮の答え「電球と明かりの見た目」）。
// 電球の形で、中に赤い「!」が入る。消えている時は暗く、灯ると明かりの色で明るい。
// 赤い「!」は、決まり「見た目」の4つの色とは別の色。

const LIGHT = '#FFE933'
const OFF_GLASS = '#8fa3c7'
const MARK = '#e0393e'

export default function Bulb({ lit, size = 34 }: { lit: boolean; size?: number }) {
  const base = lit ? '#9a9a9a' : '#1d1d1d'
  return (
    <svg viewBox="0 0 34 46" width={size} height={(size * 46) / 34} aria-hidden="true" data-part="bulb-picture" data-lit={lit}>
      <path
        d="M17 2C8.7 2 3 8 3 15.5c0 5 2.6 8.3 5.2 11 1.4 1.5 2 3 2 5h13.6c0-2 .6-3.5 2-5 2.6-2.7 5.2-6 5.2-11C31 8 25.3 2 17 2z"
        fill={lit ? LIGHT : OFF_GLASS}
        stroke="#fff"
        strokeWidth="1.6"
      />
      <rect x="15.3" y="8" width="3.4" height="12" rx="1.7" fill={MARK} />
      <circle cx="17" cy="24.2" r="2" fill={MARK} />
      <rect x="10.5" y="32.5" width="13" height="5" rx="1.5" fill={base} />
      <rect x="12.5" y="38" width="9" height="4.5" rx="2" fill={base} />
    </svg>
  )
}
