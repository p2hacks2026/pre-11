import { useLayoutEffect, useRef } from 'react'
import type { Notice } from '../api/places.ts'
import { readName } from '../name.ts'
import { wordMaxLength } from '../word.ts'
import { shownBangs } from './bang-count.ts'
import CardButton from './CardButton.tsx'
import CardIcon, { CardBulb } from './CardIcons.tsx'
import { hasBanged, latestReplyLine, openLabel, replyText } from './card-talk.ts'
import styles from './card-talk.module.css'
import { isSendKey } from './keys.ts'
import { MemoPicture } from './MiniMemo.tsx'
import type { CardTalk } from './use-card-talk.ts'

// カードの「たしかに」「返信」と、「ほか N 件の返信を表示」の部品（決まり「気づきのカード」「返信をひらく」）。
// レビューの場の card() が、本文の下（CardTalkBody）、ボタンの並び（BangButton、ReplyButton）、並びの下（CardReplyForm）に置く。

type Props = { notice: Notice; talk: CardTalk }
type ButtonProps = Props & { disabled?: boolean }

/** 「たしかに」と数（押した人の数。置いた人の分は数えない。bang-count.ts）。押した人のボタンは、明かりの色（決まり「「たしかに」」「見た目」） */
export function BangButton({ notice, talk, disabled }: ButtonProps) {
  const pressed = hasBanged(notice, readName())
  return (
    <CardButton
      part="card-bang"
      name="たしかに"
      kana="たしかに"
      picture={<CardBulb lit={false} />}
      count={shownBangs(notice.bangs)}
      countPart="card-bang-count"
      title={pressed ? '「たしかに」を取り消す' : 'たしかに'}
      pressed={pressed}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => talk.bang(notice)}
    />
  )
}

/** 「返信」と返信の数 */
export function ReplyButton({ notice, talk, disabled }: ButtonProps) {
  return (
    <CardButton
      part="card-reply"
      name="返信"
      kana="へんしん"
      picture={<CardIcon name="reply" />}
      count={notice.answers.length}
      countPart="card-reply-count"
      aria-expanded={talk.isReplying(notice.number)}
      disabled={disabled}
      onClick={() => talk.toggleReplying(notice.number)}
    />
  )
}

/** 本文（最初の一言）の下。いちばん新しい返信の1行目と、「ほか N 件の返信を表示」か「ミニメモの絵を表示」（出る時だけ）。ひろげた時は、ミニメモの絵と、全部の返信（古い順）と、「たたむ」 */
export function CardTalkBody({ notice, talk, disabled }: ButtonProps) {
  const label = openLabel(notice, false)
  // ひろげる物が無い時は、ひろげた印が残っていても、ひろげない
  const expanded = label !== null && talk.isExpanded(notice.number)
  const line = latestReplyLine(notice)
  const replies = useRef<HTMLOListElement>(null)
  const posted = talk.updates.get(notice.number)?.posted
  // 長い会話では、カードの内側もスクロールして、送った返信を見せる。定期更新では位置を変えない。
  useLayoutEffect(() => {
    if (posted !== undefined) replies.current?.lastElementChild?.scrollIntoView?.({ block: 'nearest' })
  }, [posted])
  return (
    <>
      {!expanded && line !== null && (
        <p className={styles.latest} data-part="card-latest-reply">
          {line}
        </p>
      )}
      {expanded && (
        <div className={styles.expanded} data-part="card-expanded" tabIndex={0} role="group" aria-label={`気づき ${notice.number} の絵と返信`}>
          {(notice.sketch ?? []).length > 0 && (
            <div className={styles.sketch}>
              <MemoPicture lines={notice.sketch ?? []} label={`気づき ${notice.number} のミニメモの絵`} />
            </div>
          )}
          <ol ref={replies} className={styles.replies} data-part="card-replies">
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
      )}
      {label !== null && (
        <button type="button" className={styles.more} data-part="card-open" aria-expanded={expanded} disabled={disabled} onClick={() => talk.toggleExpanded(notice.number)}>
          {expanded ? 'たたむ' : label}
        </button>
      )}
    </>
  )
}

/** ボタンの並びの下。文と、「返信」を押した時の、返信を書く欄と「送信」「閉じる」 */
export function CardReplyForm({ notice, talk }: Props) {
  const message = talk.message(notice.number)
  const replying = talk.isReplying(notice.number)
  const form = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => {
    if (replying) form.current?.scrollIntoView?.({ block: 'nearest' })
  }, [replying])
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
          ref={form}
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
