import { useState } from 'react'
import styles from './github-url-form.module.css'

// 画面「GitHub から選ぶ」の、GitHub の URL の欄と「開く」ボタン（決まり「URL で開く」）。ログインしていてもいなくても出る。

type Props = {
  /** 「開く」を押した時（欄で Enter を押した時も） */
  onOpen: (url: string) => void
  /** 開けなかった時の文。無い時は空 */
  message: string
}

export default function GithubUrlForm({ onOpen, message }: Props) {
  const [url, setUrl] = useState('')
  return (
    <form
      className={styles.form}
      data-part="url-form"
      // ブラウザの URL の確かめは使わない（形でない時の文は、この道具が出す）
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onOpen(url)
      }}
    >
      <label htmlFor="github-url">GitHub の URL</label>
      <div className={styles.row}>
        <input id="github-url" type="url" data-part="url" placeholder="https://github.com/持ち主/名前" autoComplete="off" spellCheck={false} value={url} onChange={(event) => setUrl(event.target.value)} />
        <button type="submit" data-part="open-url">
          開く
        </button>
      </div>
      <p className={styles.message} role="alert" data-part="url-message">
        {message}
      </p>
    </form>
  )
}
