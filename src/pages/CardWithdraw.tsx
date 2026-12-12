import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { withdrawNotice } from '../api/places.ts'
import { readName } from '../name.ts'
import CardIcon from './CardIcons.tsx'
import { talkMessages } from './card-talk.ts'
import styles from './card-talk.module.css'

// 決まり「取り下げる」。開いたカードのボタンの並びの終わり（「解決」の後ろ）に「取り下げる」ボタン（WithdrawButton。ひろげていなくても出る）。
// 押すと、カードの中に、「この気づきを取り下げますか。取り下げると、元に戻せません」の文と、「取り下げる」「やめる」が出る（CardWithdraw。確かめ）。
// 「やめる」を押すと、何も変わらない。「取り下げる」を押すと、その気づきが、レビューの場から無くなる（onWithdrawn）。
// 確かめを出す時は、そのカードの返信の欄と相談の欄を閉じる。確かめが出ている間に「返信」か「相談」を押すと、確かめが閉じて、その欄が開く（持ち主の ReviewPage と useCardTalk が受け持つ）。

export const withdrawMessages = {
  confirm: 'この気づきを取り下げますか。取り下げると、元に戻せません',
  failed: '取り下げられませんでした。もう一度押してください',
  gone: 'この気づきは、もう取り下げられています',
}

/** ボタンの並びの「取り下げる」 */
export function WithdrawButton({ className, disabled, onAsk }: { className?: string; disabled?: boolean; onAsk: () => void }) {
  return (
    <button type="button" className={className} data-part="card-withdraw" disabled={disabled} onClick={onAsk}>
      <CardIcon name="withdraw" />
      取り下げる
    </button>
  )
}

type Props = {
  placeId: string | undefined
  placePath: string
  number: number
  /** 取り下げられた時（この画面から、その気づきを外す） */
  onWithdrawn: (number: number) => void
  /** 「やめる」を押した時と、取り下げられなかった時（確かめを閉じる） */
  onClose: () => void
  /** 取り下げられなかった時の文 */
  onFailed: (message: string) => void
  /** 送り始めた・送り終えた（送っている間は、持ち主が、確かめを閉じない） */
  onSending?: (on: boolean) => void
}

/** 確かめ（文と、「取り下げる」「やめる」） */
export default function CardWithdraw({ placeId, placePath, number, onWithdrawn, onClose, onFailed, onSending }: Props) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  // 続けて押しても、2回送らないように（描き直しを待たずに分かる印）
  const sending = useRef(false)

  async function withdraw() {
    if (!placeId || sending.current) return
    const name = readName()
    // 名前を入れたら、この場に戻る
    if (!name) return navigate('/name', { state: { from: placePath } })
    sending.current = true
    setBusy(true)
    onSending?.(true)
    try {
      await withdrawNotice(placeId, number, name)
      onWithdrawn(number)
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      // もう取り下げられていた時は、そのまま外す（ほかの人が、先に取り下げた）
      if (reason === 'not_found') return onWithdrawn(number)
      onFailed(reason === 'solved' ? talkMessages.solved : withdrawMessages.failed)
      // 送り終えてから閉じる（送っている間は、閉じられない）
      onSending?.(false)
      onClose()
    } finally {
      sending.current = false
      onSending?.(false)
      setBusy(false)
    }
  }

  return (
    <div className={styles.withdraw} data-part="card-withdraw-area">
      <p className={styles.confirm} role="alert" data-part="card-withdraw-confirm">
        {withdrawMessages.confirm}
      </p>
      <div className={styles.confirmActions}>
        <button type="button" className={styles.withdrawYes} data-part="card-withdraw-yes" disabled={busy} onClick={() => void withdraw()}>
          取り下げる
        </button>
        <button type="button" className={styles.withdrawButton} data-part="card-withdraw-cancel" disabled={busy} onClick={onClose}>
          やめる
        </button>
      </div>
    </div>
  )
}
