import { type Ref, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Handoff, handoffFileName, handoffJson, handoffMessages, handoffText, loadHandoff } from './ai-handoff.ts'
import styles from './ai-handoff.module.css'

// 決まり「AI に渡す」。上の帯の「AI に渡す」を押すと、書き出した文と「文をコピー」「JSON を保存」「閉じる」が、
// レビューの場の上に重ねて出る。道具は AI に何も送らない（コピーと保存だけ）。書き出す中身と文は ai-handoff.ts。

/** 重ねて出ているか。出ている間は、HTML が移ろうとしても、タブを替えない（決まり「リンクで移る」） */
export const handoffOpen = () => document.querySelector('[data-part="handoff"]') !== null

/** 上の帯のボタンと、押した時に重ねて出る物。placeId は、今のタブの場 */
export default function AiHandoff({ placeId }: { placeId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={styles.barButton} data-part="ai-handoff" onClick={() => setOpen(true)}>
        AI に渡す
      </button>
      {open && createPortal(<HandoffDialog placeId={placeId} onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}

function HandoffDialog({ placeId, onClose }: { placeId: string; onClose: () => void }) {
  // 読んでいる間は loading
  const [loaded, setLoaded] = useState<Handoff | 'loading' | 'failed'>('loading')
  const [message, setMessage] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    // showModal で出すと、後ろの場には、キーボードでも触れない
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
    closeButton.current?.focus()
    // 後ろの場の Esc（気づきを置くのをやめる）は、動かさない。重ねた物の文字を押した後は、キーの届く先が body になるので、window で先に受ける
    const stop = (event: KeyboardEvent) => event.key === 'Escape' && event.stopPropagation()
    window.addEventListener('keydown', stop, true)
    return () => window.removeEventListener('keydown', stop, true)
  }, [])
  useEffect(() => {
    let current = true
    loadHandoff(placeId).then(
      (handoff) => current && setLoaded(handoff),
      () => current && setLoaded('failed'),
    )
    return () => {
      current = false
    }
  }, [placeId])

  const handoff = typeof loaded === 'string' ? null : loaded
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label="AI に渡す"
      data-part="handoff"
      // Esc でも「閉じる」でも、dialog を閉じてから外す（ブラウザが、キーボードの位置を「AI に渡す」ボタンに戻す）
      onClose={onClose}
    >
      <HandoffBody
        loaded={loaded}
        message={message}
        fieldRef={field}
        closeRef={closeButton}
        onCopy={async () => {
          if (!handoff) return
          setMessage('')
          const copied = await copyText(handoffText(handoff), field.current)
          setMessage(copied ? handoffMessages.copied : handoffMessages.copyFailed)
        }}
        onSave={() => handoff && saveFile(handoffFileName(handoff), handoffJson(handoff))}
        onClose={() => dialog.current?.close()}
      />
    </dialog>
  )
}

type BodyProps = {
  loaded: Handoff | 'loading' | 'failed'
  /** 「コピーしました」などの文 */
  message: string
  onCopy: () => void
  onSave: () => void
  onClose: () => void
  fieldRef?: Ref<HTMLTextAreaElement>
  closeRef?: Ref<HTMLButtonElement>
}

/** 重ねて出る物の中身。何が出るかを、テストで確かめられるように、分けてある */
export function HandoffBody({ loaded, message, onCopy, onSave, onClose, fieldRef, closeRef }: BodyProps) {
  const handoff = typeof loaded === 'string' ? null : loaded
  // 解決していない気づきが無い時は、文の代わりに知らせを出し、コピーと保存は押せない
  const ready = handoff !== null && handoff.notices.length > 0
  return (
    <div className={styles.body}>
      <h2 className={styles.heading}>AI に渡す</h2>
      {ready ? (
        <textarea ref={fieldRef} className={styles.text} data-part="handoff-text" aria-label="書き出した文" readOnly value={handoffText(handoff)} />
      ) : (
        <p className={styles.note} data-part="handoff-note">
          {handoff ? handoffMessages.empty : loaded === 'failed' ? handoffMessages.failed : '読んでいます…'}
        </p>
      )}
      <p className={styles.message} role="status" data-part="handoff-message">
        {message}
      </p>
      <div className={styles.actions}>
        <button ref={closeRef} type="button" className={styles.sub} data-part="handoff-close" onClick={onClose}>
          閉じる
        </button>
        <button type="button" className={styles.sub} data-part="handoff-save" disabled={!ready} onClick={onSave}>
          JSON を保存
        </button>
        <button type="button" className={styles.main} data-part="handoff-copy" disabled={!ready} onClick={onCopy}>
          文をコピー
        </button>
      </div>
    </div>
  )
}

/** 文をクリップボードに入れる。クリップボードの口が使えない所（閉じた枠など）では、欄の文を選んでコピーする */
async function copyText(text: string, field: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    if (!field) return false
    field.focus()
    field.select()
    return document.execCommand('copy')
  }
}

/** 文字を、ファイル1つとして端末に保存する */
function saveFile(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  // すぐに捨てると、保存が始まる前に消えるブラウザがあるので、少し待つ
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
