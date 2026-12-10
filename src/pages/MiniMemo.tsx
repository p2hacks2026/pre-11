import { type PointerEvent, useRef, useState } from 'react'
import type { Line } from '../../shared/notices.ts'
import { type DrawEvent, type Drawing, draw, noDrawing, toPoint } from './review-lines.ts'
import {
  type MemoTool,
  PAPER,
  afterPostFailed,
  afterPosted,
  firstMemoTool,
  memoColors,
  penOf,
  postFailedMessage,
  viewPoints,
  viewWidth,
  withMemoColor,
} from './mini-memo.ts'
import styles from './mini-memo.module.css'

// 決まり「ミニメモ」: カードの「かく」を押すと、カードの下に出る、絵を描く所。気づき1つに1つ。誰でも描き足せる。
// なぞると、選んだ色で線が出る。消しゴムは、紙の色の太い線を足す。「のせる」で、描いた線が、みんなのミニメモに足される。
// 足した線は、消せない。横4・縦3の四角。点は、ミニメモの左上からの、幅と高さの割合で持つ（どの端末でも、同じ形で出る）。

/** ミニメモの絵（描いた線の全部）。カードの「ひろげる」と、解決した後の詳細でも、これで出す */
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
}

export default function MiniMemo({ number, sketch, onPost }: Props) {
  const [tool, setTool] = useState<MemoTool>(firstMemoTool)
  const [drawing, setDrawing] = useState<Drawing>(noDrawing)
  const [posting, setPosting] = useState(false)
  const [message, setMessage] = useState('')
  // なぞっている間は、描画のたびに作り直さず、今の状態から次を決める（描いた線を変える時は、いつも、ここと drawing の両方を変える）
  const latest = useRef(drawing)

  function send(event: DrawEvent) {
    const next = draw(latest.current, event)
    if (next === latest.current) return
    latest.current = next
    setDrawing(next)
  }
  const pointOf = (event: PointerEvent<HTMLDivElement>) => toPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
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
    setPosting(true)
    setMessage('')
    try {
      await onPost(sent)
      const next = afterPosted(latest.current, sent)
      latest.current = next
      setDrawing(next)
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      const next = afterPostFailed(latest.current, sent, reason)
      latest.current = next
      setDrawing(next)
      setMessage(postFailedMessage(reason))
    } finally {
      setPosting(false)
    }
  }

  const current = drawing.stroke?.line ?? null
  return (
    <section className={styles.memo} data-part="mini-memo" aria-label={`気づき ${number} のミニメモ`}>
      <div className={styles.paper} {...handlers} data-part="memo-area">
        <MemoPicture lines={sketch} label={`気づき ${number} のミニメモの絵`}>
          {drawing.lines.map((line, index) => (
            <MemoLine key={`pending-${index}`} line={line} />
          ))}
          {current && <MemoLine line={current} />}
        </MemoPicture>
      </div>
      <div className={styles.tools} role="group" aria-label="ペンの色と消しゴム" data-part="memo-tools">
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
        <button type="button" className={styles.post} data-part="memo-post" disabled={posting || drawing.lines.length === 0} onClick={post}>
          のせる
        </button>
      </div>
      <p className={styles.message} role="alert" data-part="memo-message">
        {message}
      </p>
    </section>
  )
}
