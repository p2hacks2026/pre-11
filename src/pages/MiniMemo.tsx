import { type PointerEvent, useEffect, useId, useRef, useState } from 'react'
import type { Line } from '../../shared/notices.ts'
import { isTypingField, isUndoKey } from './keys.ts'
import { type DrawEvent, type Drawing, draw, noDrawing, toPoint } from './review-lines.ts'
import {
  type MemoTool,
  PAPER,
  afterPostFailed,
  afterPosted,
  firstMemoTool,
  forgetDrawn,
  isLastDrawn,
  markDrawn,
  memoColors,
  penOf,
  postFailedMessage,
  undoLine,
  viewPoints,
  viewWidth,
  withMemoColor,
} from './mini-memo.ts'
import styles from './mini-memo.module.css'

// 決まり「ミニメモ」: カードの「描く」を押すと、カードの下に出る、絵を描く所。気づき1つに1つ。誰でも描き足せる。
// なぞると、選んだ色で線が出る。消しゴムは、紙の色の太い線を足す。「のせる」で、描いた線が、みんなのミニメモに足される。
// 「もどす」と ⌘／Ctrl＋Z は、のせる前の線を1本ずつ消す。「とじる」で閉じると、のせる前の線は消える（部品ごと無くなる）。
// 足した線は、消せない。横4・縦3の四角。点は、ミニメモの左上からの、幅と高さの割合で持つ（どの端末でも、同じ形で出る）。

/** ミニメモの絵（描いた線の全部）。カードの「ミニメモの絵を表示」と、解決した後の詳細でも、これで出す */
export function MemoPicture({ lines, label, children }: { lines: Line[]; label: string; children?: React.ReactNode }) {
  return (
    <svg className={styles.picture} data-part="memo-picture" viewBox="0 0 100 75" role="img" aria-label={label} style={{ background: PAPER }}>
      {lines.map((line, index) => (
        <MemoLine key={index} line={line} />
      ))}
      {children}
    </svg>
  )
}

function MemoLine({ line }: { line: Line }) {
  return (
    <polyline
      data-part="memo-line"
      points={viewPoints(line)}
      fill="none"
      stroke={line.color}
      strokeWidth={viewWidth(line.width)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  )
}

type Props = {
  /** 気づきの番号（読み上げに使う） */
  number: number
  /** 今のミニメモの絵（みんなが足した線の全部） */
  sketch: Line[]
  /** 「のせる」を押した時。描いた線を送る。断られた時は、理由の語を持ったエラーを投げる（200本を超える時は memo_full） */
  onPost: (lines: Line[]) => Promise<void>
  /** 「とじる」を押した時 */
  onClose: () => void
}

/** 「のせる」が済んだ時に、少しの間だけ出す文 */
export const POSTED_NOTE = 'のせました'
/** その長さ */
const POSTED_MS = 4000

export default function MiniMemo({ number, sketch, onPost, onClose }: Props) {
  const [tool, setTool] = useState<MemoTool>(firstMemoTool)
  const [drawing, setDrawing] = useState<Drawing>(noDrawing)
  // 送っている途中の線（無い時は空）
  const [sending, setSending] = useState<Line[]>([])
  const posting = sending.length > 0
  const id = useId()
  const [message, setMessage] = useState('')
  // 「のせる」が済んだ後の、少しの間だけ出す文（次に描き始めるか、数秒で消える）
  const [posted, setPosted] = useState(false)
  // なぞっている間は、描画のたびに作り直さず、今の状態から次を決める（描いた線を変える時は、いつも、ここと drawing の両方を変える）
  const latest = useRef(drawing)
  const root = useRef<HTMLElement>(null)

  function send(event: DrawEvent) {
    const next = draw(latest.current, event)
    if (next === latest.current) return
    if (next.lines.length > latest.current.lines.length) markDrawn(id)
    setPosted(false)
    change(next)
  }
  function change(next: Drawing) {
    latest.current = next
    setDrawing(next)
  }
  const undo = () => change(undoLine(latest.current, sending))
  useEffect(() => {
    if (!posted) return
    const timer = setTimeout(() => setPosted(false), POSTED_MS)
    return () => clearTimeout(timer)
  }, [posted])
  useEffect(() => () => forgetDrawn(id), [id])
  // ⌘／Ctrl＋Z（字を打つ欄の中では、字を戻すキーのまま）
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isUndoKey(event) || isTypingField(event.target) || !isLastDrawn(id)) return
      // 気づきの詳細や解決を重ねている間は、後ろの線を消さない（後ろの場は inert）
      if (root.current?.closest('[inert]')) return
      event.preventDefault()
      undo()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  const pointOf = (event: PointerEvent<HTMLDivElement>) => toPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      // 指やペンでは、字を打つ欄や HTML の版の枠から離れないことがあるので、離す（描いた後の ⌘／Ctrl＋Z が、ミニメモに効くように）
      const focused = document.activeElement
      if (isTypingField(focused) || focused?.tagName === 'IFRAME') (focused as HTMLElement).blur()
      send({ type: 'down', pointerId: event.pointerId, point: pointOf(event), pen: penOf(tool), canDraw: true, mainButton: event.button === 0, onMark: false })
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        send({ type: 'captureFailed', pointerId: event.pointerId })
      }
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => send({ type: 'move', pointerId: event.pointerId, point: pointOf(event) }),
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => send({ type: 'up', pointerId: event.pointerId, point: pointOf(event) }),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => send({ type: 'cancel', pointerId: event.pointerId }),
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => send({ type: 'leave', pointerId: event.pointerId, point: pointOf(event) }),
  }

  async function post() {
    const sent = latest.current.lines
    if (sent.length === 0 || posting) return
    setSending(sent)
    setMessage('')
    setPosted(false)
    try {
      await onPost(sent)
      change(afterPosted(latest.current, sent))
      setPosted(true)
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      change(afterPostFailed(latest.current, sent, reason))
      setMessage(postFailedMessage(reason))
    } finally {
      setSending([])
    }
  }

  const current = drawing.stroke?.line ?? null
  return (
    <section ref={root} className={styles.memo} data-part="mini-memo" aria-label={`気づき ${number} のミニメモ`}>
      <div className={styles.paper} {...handlers} data-part="memo-area">
        <MemoPicture lines={sketch} label={`気づき ${number} のミニメモの絵`}>
          {drawing.lines.map((line, index) => (
            <MemoLine key={`pending-${index}`} line={line} />
          ))}
          {current && <MemoLine line={current} />}
        </MemoPicture>
      </div>
      <div className={styles.tools} role="group" aria-label="ミニメモの道具" data-part="memo-tools">
        {memoColors.map((choice) => (
          <button
            key={choice.color}
            type="button"
            className={styles.color}
            style={{ background: choice.color }}
            aria-label={choice.name}
            aria-pressed={tool.kind === 'pen' && tool.color === choice.color}
            data-part="memo-color"
            onClick={() => setTool((before) => withMemoColor(before, choice.color))}
          />
        ))}
        <button type="button" className={styles.eraser} aria-pressed={tool.kind === 'eraser'} data-part="memo-eraser" onClick={() => setTool({ kind: 'eraser' })}>
          消しゴム
        </button>
        <div className={styles.actions}>
          <button type="button" className={styles.undo} data-part="memo-undo" disabled={undoLine(drawing, sending) === drawing} onClick={undo}>
            もどす
          </button>
          <button type="button" className={styles.post} data-part="memo-post" disabled={posting || drawing.lines.length === 0} onClick={post}>
            のせる
          </button>
          <button type="button" className={styles.close} data-part="memo-close" aria-label="ミニメモをとじる" disabled={posting} onClick={onClose}>
            とじる
          </button>
        </div>
      </div>
      {/* 失敗の文（alert）と「のせました」（status）は、別の要素。同じ 1 行の枠に出すので、出ても、ほかの物が動かない */}
      <div className={styles.messageRow}>
        <p className={styles.message} role="alert" data-part="memo-message">
          {message}
        </p>
        <p className={styles.note} role="status" data-part="memo-posted">
          {posted && !message ? POSTED_NOTE : ''}
        </p>
      </div>
    </section>
  )
}
