import markOff from '../../design/mark-off-128.png'
import markOn from '../../design/mark-on-128.png'

// 電球の形（SVG）。夜の街の窓、運ぶ電球、解決の演出に使う。画面に置く電球は、下の BulbMark（決まり「電球の絵」）。
// （決まり「明かり」と、「まだ決めていないこと」の仮の答え「電球と明かりの見た目」）。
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

// 決まり「電球の絵」: デザイナーが描いた絵（design/mark-off.png と design/mark-on.png。500×500、透明の地、中に赤い「!」）。
// 画面に出す大きさに合わせた小さい写し（128×128。design/mark-off-128.png と design/mark-on-128.png）を使う。
// 解決していない気づきの電球は、どれも消えた絵（「たしかに」の数では変えない）。解決した気づきの電球だけ、灯った絵。
// 夜の街・運ぶ電球・解決の演出（上の Bulb）は、この絵ではない。

/** 絵の中で、電球が占める四角（500 のうちの、左 98・上 88 から、右 368・下 447）の真ん中。画像の割合 */
const CENTER_X = 0.466
const CENTER_Y = 0.535
/** 絵の余白が広い（電球は、真ん中の 6 割ほど）ので、箱（size × size*46/34。押せる広さと位置は Bulb と同じ）の 2 倍の大きさで描く */
export const PICTURE_SCALE = 2

export function BulbMark({ lit, size = 34 }: { lit: boolean; size?: number }) {
  const side = size * PICTURE_SCALE
  return (
    <span style={{ position: 'relative', display: 'block', width: size, height: (size * 46) / 34 }} aria-hidden="true">
      <img
        src={lit ? markOn : markOff}
        alt=""
        width={side}
        height={side}
        data-part="bulb-picture"
        data-lit={lit}
        draggable={false}
        style={{
          position: 'absolute',
          left: `calc(50% - ${side * CENTER_X}px)`,
          top: `calc(50% - ${side * CENTER_Y}px)`,
          maxWidth: 'none',
          transformOrigin: `${CENTER_X * 100}% ${CENTER_Y * 100}%`,
          pointerEvents: 'none',
        }}
      />
    </span>
  )
}
