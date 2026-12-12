import type { ButtonHTMLAttributes, ReactNode } from 'react'
import styles from './card-tools.module.css'

// カードのボタン1つ（決まり「気づきのカード」）。小さなひらがなの文字を上に、絵を下に出す（数がある時は、絵の右）。
// 読み上げる道具には、絵とひらがなの文字を伝えず（aria-hidden）、名前（name）と数を伝える。

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'children' | 'aria-label' | 'className'> & {
  /** data-part の名前 */
  part: string
  /** 読み上げる名前（「たしかに」「返信」など） */
  name: string
  /** 小さく出すひらがな */
  kana: string
  /** 絵 */
  picture: ReactNode
  /** 数（絵の右に出す） */
  count?: number
  /** 数の data-part */
  countPart?: string
  /** 押した印（明かりの色） */
  pressed?: boolean
  /** 帯のいちばん右の、区切りの付く物 */
  edge?: boolean
}

export default function CardButton({ part, name, kana, picture, count, countPart, pressed, edge, ...rest }: Props) {
  return (
    <button
      type="button"
      className={edge ? `${styles.act} ${styles.edge}` : styles.act}
      data-part={part}
      data-pressed={pressed}
      aria-label={count === undefined ? name : `${name} ${count}`}
      {...rest}
    >
      <span className={styles.kana} aria-hidden="true">
        {kana}
      </span>
      <span className={styles.row} aria-hidden="true">
        {picture}
        {count !== undefined && (
          <b className={styles.num} data-part={countPart}>
            {count}
          </b>
        )}
      </span>
    </button>
  )
}
