import type { Notice } from '../api/places.ts'
import { readName } from '../name.ts'
import { wordMaxLength } from '../word.ts'
import { hasBanged, latestReplyLine, replyText } from './card-talk.ts'
import styles from './card-talk.module.css'
import { isSendKey } from './keys.ts'
import { MemoPicture } from './MiniMemo.tsx'
import type { CardTalk } from './use-card-talk.ts'

// カードの「たしかに」「返信」「ひろげる」の部品（決まり「気づきのカード」）。
// レビューの場の card() が、本文の下（CardTalkBody）、ボタンの並び（BangButton、ReplyButton、OpenButton）、並びの下（CardReplyForm）に置く。

type Props = { notice: Notice; talk: CardTalk }
type ButtonProps = Props & { disabled?: boolean }

/** 「たしかに」と数。押した人のボタンは、明かりの色（決まり「「たしかに」」「見た目」） */
export function BangButton({ notice, talk, disabled }: ButtonProps) {
  const pressed = hasBanged(notice, readName())
  return (
    <button type="button" className={styles.tool} data-part="card-bang" data-pressed={pressed} aria-pressed={pressed} disabled={disabled} onClick={() => talk.bang(notice)}>
      たしかに <b data-part="card-bang-count">{notice.bangs}</b>
    </button>
  )
}

/** 「返信」と返信の数 */
export function ReplyButton({ notice, talk, disabled }: ButtonProps) {
  return (
    <button type="button" className={styles.tool} data-part="card-reply" aria-expanded={talk.isReplying(notice.number)} disabled={disabled} onClick={() => talk.toggleReplying(notice.number)}>
      返信 <b data-part="card-reply-count">{notice.answers.length}</b>
    </button>
  )
}

/** 「ひろげる」／「とじる」（決まり「ひろげる」） */
export function OpenButton({ notice, talk, disabled }: ButtonProps) {
  const expanded = talk.isExpanded(notice.number)
  return (
    <button type="button" className={styles.tool} data-part="card-open" aria-expanded={expanded} disabled={disabled} onClick={() => talk.toggleExpanded(notice.number)}>
      {expanded ? 'とじる' : 'ひろげる'}
    </button>
  )
}

/** 本文（最初の一言）の下。ふだんは、いちばん新しい返信の1行目。ひろげた時は、ミニメモの絵と、全部の返信（古い順） */
export function CardTalkBody({ notice, talk }: Props) {
  if (!talk.isExpanded(notice.number)) {
    const line = latestReplyLine(notice)
    return line === null ? null : (
      <p className={styles.latest} data-part="card-latest-reply">
        {line}
      </p>
    )
  }
  return (
    <div className={styles.expanded} data-part="card-expanded" tabIndex={0} role="group" aria-label={`気づき ${notice.number} の絵と返信`}>
      {(notice.sketch ?? []).length > 0 && (
        <div className={styles.sketch}>
          <MemoPicture lines={notice.sketch ?? []} label={`気づき ${notice.number} のミニメモの絵`} />
        </div>
      )}
      <ol className={styles.replies} data-part="card-replies">
        {notice.answers.map((answer) => (
          <li key={answer.number} data-part="card-reply-item">
            <span className={styles.author} data-part="card-reply-author">
              {answer.createdBy}
            </span>
            <span className={styles.word} data-part="card-reply-word">
              {replyText(answer)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** ボタンの並びの下。文と、「返信」を押した時の、返信を書く欄と「送信」「閉じる」 */
export function CardReplyForm({ notice, talk }: Props) {
  const message = talk.message(notice.number)
  const replying = talk.isReplying(notice.number)
  if (!replying && !message) return null
  const busy = talk.isSending(notice.number)
  return (
    <div className={styles.below}>
      {message && (
        <p className={styles.message} role="alert" data-part="card-message">
          {message}
        </p>
      )}
      {replying && (
        <form
          className={styles.form}
          data-part="reply-form"
          onSubmit={(event) => {
            event.preventDefault()
            void talk.reply(notice)
          }}
        >
          <textarea
            aria-label={`気づき ${notice.number} への返信`}
            data-part="reply-word"
            maxLength={wordMaxLength}
            rows={2}
            value={talk.draft(notice.number)}
            readOnly={busy}
            autoFocus
            onChange={(event) => talk.write(notice.number, event.target.value)}
            onKeyDown={(event) => {
              // ⌘／Ctrl＋Enter は「送信」と同じ（決まり「一言」）
              if (!isSendKey(event.nativeEvent)) return
              event.preventDefault()
              void talk.reply(notice)
            }}
          />
          <button type="submit" className={styles.send} data-part="reply-send" disabled={busy}>
            送信
          </button>
          {/* 閉じても、書きかけの一言は消えない（開き直すと、そのまま出る。決まり「返信」） */}
          <button type="button" className={styles.closeReply} data-part="reply-close" onClick={() => talk.toggleReplying(notice.number)}>
            閉じる
          </button>
        </form>
      )}
    </div>
  )
}
