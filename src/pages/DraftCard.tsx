import type { Ref } from 'react'
import { wordMaxLength } from '../word.ts'
import styles from './review-page.module.css'

// 置く途中のカード（決まり「気づきの置き方」）。電球の横に出て、一言を書く欄と、「のせる」「やめる」ボタンが付く。
// 一言は100文字まで（決まり「一言」）。空の時に置かないのは、「のせる」を押した時の判断（review-bulbs.ts の beforePut）

type Props = {
  word: string
  /** 置けなかった時の文（一言が空の時など） */
  message: string
  onWord: (word: string) => void
  onPut: () => void
  onCancel: () => void
  inputRef?: Ref<HTMLTextAreaElement>
}

export default function DraftCard({ word, message, onWord, onPut, onCancel, inputRef }: Props) {
  return (
    <li className={`${styles.card} ${styles.draftCard}`} data-part="draft-card" data-hot="true">
      <label className={styles.draftLabel}>
        気づいた事
        <textarea ref={inputRef} name="word" data-part="word" maxLength={wordMaxLength} rows={3} value={word} onChange={(event) => onWord(event.target.value)} />
      </label>
      <p className={styles.draftMessage} role="alert" data-part="draft-message">
        {message}
      </p>
      <div className={styles.draftActions}>
        <button type="button" className={styles.sub} data-part="cancel-notice" onClick={onCancel}>
          やめる
        </button>
        <button type="button" data-part="put-notice" onClick={onPut}>
          のせる
        </button>
      </div>
    </li>
  )
}
