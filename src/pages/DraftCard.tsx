import type { Ref } from 'react'
import { wordMaxLength } from '../word.ts'
import { isSendKey } from './keys.ts'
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
  /** 送っている間は true。一言も、ボタンも、変えられない */
  busy?: boolean
}

export default function DraftCard({ word, message, onWord, onPut, onCancel, inputRef, busy = false }: Props) {
  return (
    <li className={`${styles.card} ${styles.draftCard}`} data-part="draft-card" data-hot="true">
      <label className={styles.draftLabel}>
        気づいた事
        <textarea
          ref={inputRef}
          name="word"
          data-part="word"
          maxLength={wordMaxLength}
          rows={3}
          value={word}
          readOnly={busy}
          onChange={(event) => onWord(event.target.value)}
          onKeyDown={(event) => {
            // ⌘／Ctrl＋Enter は「のせる」と同じ（決まり「一言」）
            if (!isSendKey(event.nativeEvent)) return
            event.preventDefault()
            if (!busy) onPut()
          }}
        />
      </label>
      <p className={styles.draftMessage} role="alert" data-part="draft-message">
        {message}
      </p>
      <div className={styles.draftActions}>
        <button type="button" className={styles.sub} data-part="cancel-notice" disabled={busy} onClick={onCancel}>
          やめる
        </button>
        <button type="button" data-part="put-notice" disabled={busy} onClick={onPut}>
          のせる
        </button>
      </div>
    </li>
  )
}
