import { useEffect, useRef, useState } from 'react'
import face from '../../design/guide-face.png'
import type { Suggestion } from '../../shared/suggestions.ts'
import { askSuggestions } from '../api/suggestions.ts'
import CopyButton from './CopyButton.tsx'
import { suggestionsText } from './copy-text.ts'
import styles from './kurame.module.css'

// 決まり「くらめちゃんの提案」。レビューの場の左下の端から、くらめちゃんが顔を出す。押すと吹き出し（幅が狭い時は、下から出る欄）。
// 「この画面の提案を聞く」を押した時だけ聞く。提案は、この部品の中だけに持ち、閉じる・タブを替える・場を開き直すと消える。
// 絵は、顔の絵（design/guide-face.png）を丸く切り抜いて、下に紙の色を敷いて出す。

export type Talk =
  | { kind: 'idle' }
  | { kind: 'thinking' }
  | { kind: 'done'; suggestions: Suggestion[] }
  | { kind: 'error'; message: string }

type BubbleProps = { talk: Talk; onAsk: () => void; onClose: () => void }

/** 吹き出しの中身 */
export function KurameBubble({ talk, onAsk, onClose }: BubbleProps) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
  }, [])
  return (
    <section
      ref={panel}
      className={styles.bubble}
      data-part="kurame-bubble"
      aria-label="くらめちゃんの提案"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // 置く状態をやめる Esc には、渡さない
        event.stopPropagation()
        onClose()
      }}
    >
      <header className={styles.head} data-thinking={talk.kind === 'thinking'}>
        <img src={face} alt="" />
        <h2>くらめちゃんの提案</h2>
        <button type="button" className={styles.close} data-part="kurame-close" onClick={onClose}>
          閉じる
        </button>
      </header>

      <div className={styles.body} aria-live="polite">
        {talk.kind === 'thinking' && (
          <p data-part="kurame-thinking">
            くらめちゃんが考えています
            <span className={styles.dots} aria-hidden="true">
              <span>.</span>
              <span>.</span>
              <span>.</span>
            </span>
            <span className={styles.srOnly}>…</span>
          </p>
        )}
        {talk.kind === 'error' && <p data-part="kurame-error">{talk.message}</p>}
        {talk.kind === 'done' && (
          <ol className={styles.list}>
            {talk.suggestions.map((suggestion, at) => (
              <li key={at} data-part="kurame-suggestion">
                <h3>{suggestion.title}</h3>
                <p>{suggestion.body}</p>
                <p className={styles.tags}>
                  <span>{suggestion.basis}</span>
                  {suggestion.noticeNumber !== null && <span>{`気づき ${suggestion.noticeNumber} について`}</span>}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* 提案が出ている間だけ。押すと、出ている提案の全部が、文字として、クリップボードに入る。
          提案が長くても見えるように、送る欄（aria-live の欄）の外に置く */}
      {talk.kind === 'done' && (
        <div className={styles.copyRow}>
          <CopyButton key={suggestionsText(talk.suggestions)} text={suggestionsText(talk.suggestions)} part="kurame-copy" label="提案をコピー" buttonClass={styles.copy} statusClass={styles.copyStatus} />
        </div>
      )}

      <footer className={styles.foot}>
        {/* disabled にすると、フォーカスが外れて、Esc やキーボードで続けられなくなるので、押せない印だけ付ける */}
        <button type="button" className={styles.ask} data-part="kurame-ask" aria-disabled={talk.kind === 'thinking'} onClick={() => talk.kind !== 'thinking' && onAsk()}>
          この画面の提案を聞く
        </button>
        <p>押すと、画面と気づきの一言を、AI（Claude）に送ります。名前は送りません</p>
      </footer>
    </section>
  )
}

export default function Kurame({ placeId }: { placeId: string }) {
  const [open, setOpen] = useState(false)
  const [talk, setTalk] = useState<Talk>({ kind: 'idle' })
  const faceButton = useRef<HTMLButtonElement>(null)
  // 今聞いている物。閉じた後や、場を離れた後に届いた答えは、出さない
  const asking = useRef<AbortController | null>(null)
  useEffect(() => () => asking.current?.abort(), [])

  function close() {
    asking.current?.abort()
    asking.current = null
    setTalk({ kind: 'idle' })
    setOpen(false)
    faceButton.current?.focus({ preventScroll: true })
  }
  async function ask() {
    const mine = new AbortController()
    asking.current = mine
    setTalk({ kind: 'thinking' })
    const asked = await askSuggestions(placeId, mine.signal)
    if (asking.current !== mine) return
    setTalk(asked.ok ? { kind: 'done', suggestions: asked.suggestions } : { kind: 'error', message: asked.message })
  }

  return (
    <>
      {open && <KurameBubble talk={talk} onAsk={() => void ask()} onClose={close} />}
      <button ref={faceButton} type="button" className={styles.face} data-part="kurame" aria-label="くらめちゃん" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        <img src={face} alt="" />
      </button>
    </>
  )
}
