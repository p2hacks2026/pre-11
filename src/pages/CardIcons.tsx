import type { ReactNode } from 'react'
import markOff from '../../design/mark-off-128.png'
import markOn from '../../design/mark-on-128.png'
import styles from './card-tools.module.css'

// カードのボタンの絵（決まり「気づきのカード」）。主の色の帯の上に、文字（ひらがな）の下に出す。
// 「たしかに」と「解決」は、電球の絵（決まり「電球の絵」）を、紙の色の丸の上に載せる。ほかは SVG（32 四方の座標。色は文字と同じ）。
// どの絵も、読み上げには出さない（aria-hidden）。ボタンの名前は、ボタンの aria-label。

export type IconName = 'reply' | 'draw' | 'consult' | 'work' | 'withdraw' | 'more' | 'less'

/** 絵の中身 */
const shapes: Record<IconName, ReactNode> = {
  // 吹き出し
  reply: <path d="M16 5C8.8 5 3 9.5 3 15c0 3 1.7 5.6 4.4 7.4L6 28l6.2-3.4c1.2.3 2.5.4 3.8.4 7.2 0 13-4.5 13-10S23.2 5 16 5z" fill="currentColor" />,
  // ペン
  draw: (
    <>
      <path d="M21.5 4.5l6 6L12 26l-7.5 1.5L6 20z" fill="#8FA4F0" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M6 20l6 6" stroke="currentColor" strokeWidth="2" fill="none" />
    </>
  ),
  // はてな
  consult: (
    <>
      <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path d="M12.5 13a3.5 3.5 0 1 1 5 3.2c-1 .6-1.5 1.2-1.5 2.3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="16" cy="22.5" r="1.6" fill="currentColor" />
    </>
  ),
  // ひと
  work: (
    <>
      <circle cx="16" cy="10" r="5" fill="currentColor" />
      <path d="M6 27c0-6 4.5-10 10-10s10 4 10 10z" fill="currentColor" />
    </>
  ),
  // ×
  withdraw: <path d="M8 8l16 16M24 8L8 24" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" />,
  // 下向きの三角（「ひろげる」）
  more: <path d="M6 10h20L16 24z" fill="currentColor" />,
  // 上向きの三角（「しまう」）
  less: <path d="M6 22h20L16 8z" fill="currentColor" />,
}

/** SVG の絵1つ */
export default function CardIcon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 32 32" className={styles.picture} aria-hidden="true" focusable="false" data-part="card-icon" data-icon={name}>
      {shapes[name]}
    </svg>
  )
}

/** 電球の絵（消えている／灯っている）。紙の色の丸の上に載せる（帯の上でも見分けられるように） */
export function CardBulb({ lit }: { lit: boolean }) {
  return (
    <span className={styles.disc} aria-hidden="true" data-part="card-icon" data-icon={lit ? 'bulb-on' : 'bulb-off'}>
      <img src={lit ? markOn : markOff} alt="" width="34" height="34" draggable={false} />
    </span>
  )
}
