import CardButton from './CardButton.tsx'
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
  /** 「取り組む」を押した時 */
  onStart: () => void
  disabled?: boolean
}

export function WorkStartButton({ onStart, disabled }: StartProps) {
  return <CardButton part="work-start" name="取り組む" kana="とりくむ" picture={<CardIcon name="work" />} disabled={disabled} onClick={onStart} />
}

type StopProps = {
  /** 「取り組みをやめる」を押した時 */
  onStop: () => void
  disabled?: boolean
}

export function WorkStopButton({ onStop, disabled }: StopProps) {
  return <CardButton part="work-stop" name="取り組みをやめる" kana="やめる" picture={<CardIcon name="work" />} disabled={disabled} onClick={onStop} />
}

/** 「◯◯さん取り組み中」の札。見せるだけ */
export default function WorkTag({ workingBy }: { workingBy: string }) {
  return (
    <span className={styles.tag} data-part="work-tag">
      {workingLabel(workingBy)}
    </span>
  )
}
