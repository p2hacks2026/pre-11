import { useEffect, useRef, useState } from 'react'
import face from '../../design/guide-face.png'
import type { Idea } from '../../shared/suggestions.ts'
import { consultNotice } from '../api/suggestions.ts'
import CardIcon from './CardIcons.tsx'
import CopyButton from './CopyButton.tsx'
import { ideasText } from './copy-text.ts'
import styles from './card-consult.module.css'
import talkStyles from './card-talk.module.css'

// 決まり「くらめちゃんに相談」。開いたカードの「相談」を押すと、カードの中に相談の欄が開く。
// 「この気づきの直し方を聞く」を押した時だけ、その気づき1つの直し方の案を聞く。案は、この部品の持ち主（useConsult）の中だけに持ち、
// 「閉じる」・カードをしまう・タブを替える・場を開き直すと消える（残さない）。

export type ConsultTalk = { kind: 'idle' } | { kind: 'thinking' } | { kind: 'done'; ideas: Idea[] } | { kind: 'error'; message: string }

/** 送る物の説明（仕様書の文） */
export const consultNote = '押すと、画面と、この気づきを、AI（Claude）に送ります。名前は送りません'

/** 相談の欄の様子。気づきの番号ごとに持つ */
export function useConsult(placeId: string | undefined, openCards: ReadonlySet<number>) {
  const [talks, setTalks] = useState<ReadonlyMap<number, ConsultTalk>>(new Map())
  // 今聞いている物（番号ごと）。閉じた後や、場を離れた後に届いた答えは、出さない
  const asking = useRef(new Map<number, AbortController>())

  function close(number: number) {
    asking.current.get(number)?.abort()
    asking.current.delete(number)
    setTalks((now) => {
      if (!now.has(number)) return now
      const next = new Map(now)
      next.delete(number)
      return next
    })
  }
  function closeAll() {
    for (const one of asking.current.values()) one.abort()
    asking.current.clear()
    setTalks((now) => (now.size === 0 ? now : new Map()))
  }
  function toggle(number: number) {
    if (talks.has(number)) close(number)
    else setTalks((now) => new Map(now).set(number, { kind: 'idle' }))
  }
  async function ask(number: number) {
    if (!placeId || asking.current.has(number)) return
    const mine = new AbortController()
    asking.current.set(number, mine)
    setTalks((now) => new Map(now).set(number, { kind: 'thinking' }))
    const consulted = await consultNotice(placeId, number, mine.signal)
    if (asking.current.get(number) !== mine) return
    asking.current.delete(number)
    setTalks((now) => new Map(now).set(number, consulted.ok ? { kind: 'done', ideas: consulted.ideas } : { kind: 'error', message: consulted.message }))
  }

  // カードをしまうと、相談の欄は消える
  useEffect(() => {
    for (const number of talks.keys()) if (!openCards.has(number)) close(number)
    // 開いているカードの集まりが変わった時だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCards])
  // タブを替える（別の場になる）と、場を離れると、消える
  useEffect(() => {
    closeAll()
    return closeAll
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeId])

  return { talk: (number: number) => talks.get(number), toggle, ask, close }
}

/** カードのボタンの並びの「相談」 */
export function ConsultButton({ expanded, disabled, onClick }: { expanded: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={talkStyles.tool} data-part="card-consult" aria-expanded={expanded} disabled={disabled} onClick={onClick}>
      <CardIcon name="consult" />
      相談
    </button>
  )
}

/** 相談の欄 */
export function ConsultPanel({ talk, onAsk, onClose }: { talk: ConsultTalk; onAsk: () => void; onClose: () => void }) {
  return (
    <section
      className={styles.panel}
      data-part="card-consult-panel"
      aria-label="くらめちゃんに相談"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        // 置く状態をやめる Esc には、渡さない
        event.stopPropagation()
        onClose()
      }}
    >
      <header className={styles.head} data-thinking={talk.kind === 'thinking'}>
        <img src={face} alt="" />
        <h3>くらめちゃんに相談</h3>
        <button type="button" className={styles.close} data-part="card-consult-close" onClick={onClose}>
          閉じる
        </button>
      </header>
      {/* disabled にすると、フォーカスが外れて、キーボードで続けられなくなるので、押せない印だけ付ける */}
      <button type="button" className={styles.ask} data-part="card-consult-ask" aria-disabled={talk.kind === 'thinking'} onClick={() => talk.kind !== 'thinking' && onAsk()}>
        この気づきの直し方を聞く
      </button>
      <p className={styles.note} data-part="card-consult-note">
        {consultNote}
      </p>
      <div aria-live="polite">
        {talk.kind === 'thinking' && (
          <p className={styles.thinking} data-part="card-consult-thinking">
            くらめちゃんが考えています…
          </p>
        )}
        {talk.kind === 'error' && (
          <p className={styles.error} data-part="card-consult-error">
            {talk.message}
          </p>
        )}
        {talk.kind === 'done' && (
          <ol className={styles.ideas}>
            {talk.ideas.map((idea, at) => (
              <li key={at} data-part="card-consult-idea">
                <h4>{idea.title}</h4>
                <p>{idea.body}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
      {/* 案が出ている間だけ。押すと、出ている案の全部（題と文）が、文字として、クリップボードに入る */}
      {talk.kind === 'done' && (
        <div className={styles.copyRow}>
          <CopyButton key={ideasText(talk.ideas)} text={ideasText(talk.ideas)} part="card-consult-copy" label="案をコピー" buttonClass={styles.copy} statusClass={styles.copyStatus} />
        </div>
      )}
    </section>
  )
}
