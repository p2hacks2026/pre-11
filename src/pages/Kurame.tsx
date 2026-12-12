import { useEffect, useRef, useState } from 'react'
import face from '../../design/guide-face.png'
import peek from '../../design/guide-peek-480.png'
import type { Suggestion } from '../../shared/suggestions.ts'
import { askSuggestions } from '../api/suggestions.ts'
import CopyButton from './CopyButton.tsx'
import { suggestionsText } from './copy-text.ts'
import { wordFromSuggestion } from './suggestion-word.ts'
import styles from './kurame.module.css'

// 決まり「くらめちゃんの提案」。レビューの場の右の端から、くらめちゃんがのぞく（「気づきを追加」のすぐ上）。押すと吹き出し（くらめちゃんの左。幅が狭い時は上）。
// 「この画面の提案を聞く」を押した時だけ聞く。提案は、この部品の中だけに持ち、閉じる・タブを替える・場を開き直すと消える。
// 絵は、右の端からのぞく絵（design/guide-peek.png の、余白を切った写し guide-peek-480.png）。丸くは切り抜かない。吹き出しの見出しの小さな顔は、今までどおり guide-face.png。

export type Talk =
  | { kind: 'idle' }
  | { kind: 'thinking' }
  | { kind: 'done'; suggestions: Suggestion[] }
  | { kind: 'error'; message: string }

type BubbleProps = { talk: Talk; onAsk: () => void; onClose: () => void; onPlace?: (word: string) => void; focusOnOpen?: boolean }

/** 吹き出しの中身 */
export function KurameBubble({ talk, onAsk, onClose, onPlace, focusOnOpen = true }: BubbleProps) {
  const panel = useRef<HTMLElement>(null)
  // 置いた後に、もう一度開いた時は、フォーカスを取らない（置いたばかりのカードへ、キーボードで行けるように）
  useEffect(() => {
    if (focusOnOpen) panel.current?.focus({ preventScroll: true })
    // 開いた時に1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
                {/* 気づきに触れていない提案だけ。押すと、吹き出しが引っ込み、置く所を選ぶ形になる */}
                {suggestion.noticeNumber === null && onPlace && (
                  <button type="button" className={styles.place} data-part="kurame-place" onClick={() => onPlace(wordFromSuggestion(suggestion.title))}>
                    電球にする
                  </button>
                )}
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

/**
 * placing: 「電球にする」で置く状態の間（吹き出しは引っ込む。提案は、この部品が持ったまま。終わると、同じ提案のまま、もう一度開く）。
 * onPlace: 「電球にする」を押した時。一言に入れる文字（提案の題）を渡す。置く状態にするのは、呼んだ側
 */
export default function Kurame({ placeId, placing = false, onPlace }: { placeId: string; placing?: boolean; onPlace?: (word: string) => void }) {
  const [open, setOpen] = useState(false)
  const [talk, setTalk] = useState<Talk>({ kind: 'idle' })
  const faceButton = useRef<HTMLButtonElement>(null)
  // 「電球にする」で置いた後の、開き直し（フォーカスを取らない）
  const returning = useRef(false)
  useEffect(() => {
    if (placing) returning.current = true
  }, [placing])
  // 今聞いている物。閉じた後や、場を離れた後に届いた答えは、出さない
  const asking = useRef<AbortController | null>(null)
  useEffect(() => () => asking.current?.abort(), [])

  function close() {
    returning.current = false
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
      {open && !placing && <KurameBubble talk={talk} onAsk={() => void ask()} onClose={close} onPlace={onPlace} focusOnOpen={!returning.current} />}
      <button ref={faceButton} type="button" className={styles.face} data-part="kurame" aria-label="くらめちゃん" aria-expanded={open && !placing} aria-disabled={placing} data-thinking={talk.kind === 'thinking'} onClick={() => !placing && (open ? close() : setOpen(true))}>
        <img src={peek} alt="" width={424} height={480} />
      </button>
    </>
  )
}
