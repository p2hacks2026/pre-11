import { useState } from 'react'
import styles from './work-tag.module.css'

// 決まり「取り組む」: カードの「取り組む」ボタン（ボタンの並び）と、「◯◯さん取り組み中」の札（カードの右上）。
// 取り組み中の時は、「取り組む」ボタンを出さない。札を押すと「取り組みをやめる」が出て、押すと札が外れる。誰でも外せる。

/** 札の文（◯◯ は、押した人が入れた名前） */
export function workingLabel(name: string): string {
  return `${name}さん取り組み中`
}

type StartProps = {
  /** ボタンの並びの、ほかのボタンと同じ見た目 */
  className?: string
  /** 「取り組む」を押した時 */
  onStart: () => void
  disabled?: boolean
}

export function WorkStartButton({ className, onStart, disabled }: StartProps) {
  return (
    <button type="button" className={className} data-part="work-start" disabled={disabled} onClick={onStart}>
      取り組む
    </button>
  )
}

type TagProps = {
  /** 札の名前（取り組み中の人が入れた名前） */
  workingBy: string
  /** 「取り組みをやめる」を押した時 */
  onStop: () => void
  /** 送っている間は、押せない */
  busy?: boolean
}

export default function WorkTag({ workingBy, onStop, busy = false }: TagProps) {
  // 札を押して「取り組みをやめる」を出しているか
  const [asking, setAsking] = useState(false)
  return (
    <span className={styles.wrap}>
      {asking && (
        <button
          type="button"
          className={styles.stop}
          data-part="work-stop"
          disabled={busy}
          onClick={() => {
            setAsking(false)
            onStop()
          }}
        >
          取り組みをやめる
        </button>
      )}
      <button type="button" className={styles.tag} data-part="work-tag" aria-expanded={asking} onClick={() => setAsking((open) => !open)}>
        {workingLabel(workingBy)}
      </button>
    </span>
  )
}
