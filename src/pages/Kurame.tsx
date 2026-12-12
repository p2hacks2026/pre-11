import { useEffect, useRef, useState } from 'react'
import face from '../../design/guide-face.png'
import peek from '../../design/guide-peek-480.png'
import type { Suggestion } from '../../shared/suggestions.ts'
import { askSuggestions } from '../api/suggestions.ts'
import KurameRig from '../KurameRig.tsx'
import CopyButton from './CopyButton.tsx'
import { suggestionsText } from './copy-text.ts'
import { wordFromSuggestion } from './suggestion-word.ts'
import styles from './kurame.module.css'

// 右端の顔を押すと立ち絵と吹き出しが出る。「この画面の提案を聞く」を押すまで送信しない。
// 提案はここだけに持ち、閉じる・タブを替える・場を開き直すと消える。
export type Talk =
  | { kind: 'idle' }
  | { kind: 'thinking' }
  | { kind: 'done'; suggestions: Suggestion[] }
  | { kind: 'error'; message: string }

type BubbleProps = { talk: Talk; onAsk: () => void; onClose: () => void; onPlace?: (word: string) => void }

/** 開いている間だけ立ち絵を動かす。配置中は吹き出しと一緒に外す。 */
export function KurameBubble(props: BubbleProps) {
  return (
    <div className={styles.scene}>
      <TalkPanel {...props} />
      <KurameRig className={styles.portrait} alt="くらめちゃん" width={848} height={1200} />
    </div>
  )
}

function TalkPanel({ talk, onAsk, onClose, onPlace }: BubbleProps) {
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    // 顔を押して開いた時だけ選ぶ。配置後は同じ提案が戻るので、カードからフォーカスを奪わない。
    if (talk.kind === 'idle') panel.current?.focus({ preventScroll: true })
    // 高さが足りず吹き出し全体を送った時も、答えは先頭から見せる。
    if (panel.current) panel.current.scrollTop = 0
  }, [talk.kind])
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
        {talk.kind === 'idle' && <p>この画面をもっと使いやすくする方法を、一緒に考えよう！</p>}
        {talk.kind === 'thinking' && <p className={styles.thinking} data-part="kurame-thinking">考え中…</p>}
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
                  <div className={styles.actions}>
                    <button type="button" className={styles.place} data-part="kurame-place" onClick={() => onPlace(wordFromSuggestion(suggestion.title))}>
                      電球にする
                    </button>
                    <span>画面で置く場所を選んでね</span>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      <footer className={styles.foot}>
        {talk.kind === 'done' && (
          <CopyButton key={suggestionsText(talk.suggestions)} text={suggestionsText(talk.suggestions)} part="kurame-copy" label="提案をコピー" buttonClass={styles.copy} statusClass={styles.copyStatus} />
        )}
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
export default function Kurame({ placeId, placing = false, onOpen, onPlace }: { placeId: string; placing?: boolean; onOpen?: () => void; onPlace?: (word: string) => void }) {
  const [open, setOpen] = useState(false)
  function showSuggestions() {
    onOpen?.()
    setOpen(true)
  }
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
    // 顔のボタンが再び表示されてから、選ぶ所を戻す
    requestAnimationFrame(() => faceButton.current?.focus({ preventScroll: true }))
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
      {open && !placing && <KurameBubble talk={talk} onAsk={() => void ask()} onClose={close} onPlace={onPlace} />}
      <button ref={faceButton} type="button" className={styles.face} data-part="kurame" aria-label="くらめちゃん" aria-expanded={open && !placing} hidden={open || placing} onClick={showSuggestions}>
        <img src={peek} alt="" width={424} height={480} />
      </button>
    </>
  )
}
