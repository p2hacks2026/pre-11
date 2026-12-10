import { useState } from 'react'
import styles from './work-tag.module.css'

// 決まり「取り組む」: カードの「取り組む」ボタンか、「◯◯さん取り組み中」の札。
// 取り組み中の時は、「取り組む」ボタンを出さない。札を押すと「取り組みをやめる」が出て、押すと札が外れる。誰でも外せる。

type Props = {
  /** 札の名前（取り組み中の人が入れた名前）。札が無い時は null */
  workingBy: string | null
  /** 「取り組む」を押した時 */
  onStart: () => void
  /** 「取り組みをやめる」を押した時 */
  onStop: () => void
  /** 送っている間は、押せない */
  busy?: boolean
}

/** 札の文（◯◯ は、押した人が入れた名前） */
export function workingLabel(name: string): string {
  return `${name}さん取り組み中`
}

export default function WorkTag({ workingBy, onStart, onStop, busy = false }: Props) {
  // 札を押して「取り組みをやめる」を出しているか
  const [asking, setAsking] = useState(false)
  if (workingBy === null) {
    return (
      <button type="button" className={styles.start} data-part="work-start" disabled={busy} onClick={onStart}>
        取り組む
      </button>
    )
  }
  return (
    <span className={styles.wrap}>
      <button type="button" className={styles.tag} data-part="work-tag" aria-expanded={asking} onClick={() => setAsking((open) => !open)}>
        {workingLabel(workingBy)}
      </button>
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
    </span>
  )
}
