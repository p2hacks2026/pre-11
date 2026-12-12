import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { withdrawNotice } from '../api/places.ts'
import { readName } from '../name.ts'
import { talkMessages } from './card-talk.ts'
import styles from './card-talk.module.css'

// ひろげたカードの下の方の「取り下げる」（決まり「取り下げる」）。押し間違えにくいように、ひろげた時だけ出す。
// 押すと、「この気づきを取り下げますか。取り下げると、元に戻せません」の文と、「取り下げる」「やめる」が出る。
// 「やめる」を押すと、何も変わらない。「取り下げる」を押すと、その気づきが、レビューの場から無くなる（onWithdrawn）。
// カードをとじると、この部品ごと無くなるので、確かめの文も消える（開き直すと、また「取り下げる」だけから）。

export const withdrawMessages = {
  confirm: 'この気づきを取り下げますか。取り下げると、元に戻せません',
  failed: '取り下げられませんでした。もう一度押してください',
  gone: 'この気づきは、もう取り下げられています',
}

type Props = {
  placeId: string | undefined
  placePath: string
  number: number
  disabled?: boolean
  /** 取り下げられた時（この画面から、その気づきを外す） */
  onWithdrawn: (number: number) => void
}

export default function CardWithdraw({ placeId, placePath, number, disabled, onWithdrawn }: Props) {
  const navigate = useNavigate()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  // 続けて押しても、2回送らないように（描き直しを待たずに分かる印）
  const sending = useRef(false)

  async function withdraw() {
    if (!placeId || sending.current) return
    const name = readName()
    // 名前を入れたら、この場に戻る
    if (!name) return navigate('/name', { state: { from: placePath } })
    sending.current = true
    setBusy(true)
    setMessage('')
    try {
      await withdrawNotice(placeId, number, name)
      onWithdrawn(number)
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      // もう取り下げられていた時は、そのまま外す（ほかの人が、先に取り下げた）
      if (reason === 'not_found') return onWithdrawn(number)
      setMessage(reason === 'solved' ? talkMessages.solved : withdrawMessages.failed)
      setAsking(false)
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  return (
    <div className={styles.withdraw} data-part="card-withdraw-area">
      {asking ? (
        <>
          <p className={styles.confirm} role="alert" data-part="card-withdraw-confirm">
            {withdrawMessages.confirm}
          </p>
          <div className={styles.confirmActions}>
            <button type="button" className={styles.withdrawYes} data-part="card-withdraw-yes" disabled={busy} onClick={() => void withdraw()}>
              取り下げる
            </button>
            <button type="button" className={styles.withdrawButton} data-part="card-withdraw-cancel" disabled={busy} onClick={() => setAsking(false)}>
              やめる
            </button>
          </div>
        </>
      ) : (
        <>
          <button type="button" className={styles.withdrawButton} data-part="card-withdraw" disabled={disabled} onClick={() => {
              setMessage('')
              setAsking(true)
            }}>
            取り下げる
          </button>
          {message && (
            <p className={styles.message} role="alert" data-part="card-withdraw-message">
              {message}
            </p>
          )}
        </>
      )}
    </div>
  )
}
