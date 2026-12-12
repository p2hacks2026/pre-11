import CardIcon from './CardIcons.tsx'
import styles from './work-tag.module.css'

// 決まり「取り組む」: カードの「取り組む」ボタン（ボタンの並び）と、「◯◯さん取り組み中」の札（カードの右上）。
// 取り組み中の時は、「取り組む」ボタンの所に「取り組みをやめる」ボタンを出す（1回押すと、札が外れて、「取り組む」に戻る。誰でも外せる）。
// 札は、見せるだけ（押しても何も起きない。ボタンではない）。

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
      <CardIcon name="work" />
      取り組む
    </button>
  )
}

type StopProps = {
  /** ボタンの並びの、ほかのボタンと同じ見た目 */
  className?: string
  /** 「取り組みをやめる」を押した時 */
  onStop: () => void
  disabled?: boolean
}

export function WorkStopButton({ className, onStop, disabled }: StopProps) {
  return (
    <button type="button" className={className} data-part="work-stop" disabled={disabled} onClick={onStop}>
      <CardIcon name="work" />
      取り組みをやめる
    </button>
  )
}

/** 「◯◯さん取り組み中」の札。見せるだけ */
export default function WorkTag({ workingBy }: { workingBy: string }) {
  return (
    <span className={styles.tag} data-part="work-tag">
      {workingLabel(workingBy)}
    </span>
  )
}
