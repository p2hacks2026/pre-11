import { type PointerEvent, useEffect, useId, useRef, useState } from 'react'
import { imageLine, resizeSelection, selectionSize, selectLines, translate } from './memo-edit.ts'
import { MAX_NOTICE_BYTES, type Line, type Point } from '../../shared/notices.ts'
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

  viewPoints,
  viewWidth,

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
  if (line.image) {
    const [[x, y], [right, bottom]] = line.points
    return <image href={line.image} x={x} y={y * .75} width={right - x} height={(bottom - y) * .75} />
  }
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
  const [lasso, setLasso] = useState(false)
  const [width, setWidth] = useState(3)
  const [ink, setInk] = useState(firstMemoTool.kind === 'pen' ? firstMemoTool.color : '#212121')
  const [selected, setSelected] = useState<number[]>([])
  const [outline, setOutline] = useState<Point[]>([])
  const gesture = useRef<{ id: number; path: Point[]; base: Line[]; moving: boolean } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const past = useRef<Line[][]>([])
  const future = useRef<Line[][]>([])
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
    if (next.lines.length > latest.current.lines.length) remember(latest.current.lines)
    setPosted(false)
    change(next)
  }
  function change(next: Drawing) {
    latest.current = next
    setDrawing(next)
  }
  function remember(lines: Line[]) {
    past.current.push(lines)
    future.current = []
    markDrawn(id)
    setPosted(false)
  }
  function historyStep(from: Line[][], to: Line[][]) {
    if (posting || reading || latest.current.stroke || gesture.current) return
    const lines = from.pop()
    if (!lines) return
    to.push(latest.current.lines)
    setSelected([])
    change({ lines, stroke: null })
  }
  const undo = () => historyStep(past.current, future.current)
  function resize(factor: number) {
    if (posting || reading || gesture.current || latest.current.stroke) return
    const base = latest.current.lines
    const lines = resizeSelection(base, selected, factor)
    if (lines === base) return
    remember(base)
    change({ lines, stroke: null })
  }
  function choosePen(color: string) {
    if (gesture.current || latest.current.stroke) return
    setLasso(false)
    setSelected([])
    setInk(color)
    setTool({ kind: 'pen', color })
  }
  async function insert(file: File) {
    setReading(true)
    setMessage('')
    try {
      const line = await imageLine(file)
      const lines = latest.current.lines
      remember(lines)
      change({ lines: [...lines, line], stroke: null })
      setLasso(true)
      setSelected([lines.length])
    } catch {
      setMessage('画像を読めませんでした。16MB 以下の PNG・JPEG・WebP を選んでください')
    } finally {
      setReading(false)
    }
  }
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
  function moveSelection(event: PointerEvent<HTMLDivElement>, finish = false) {
    const g = gesture.current
    if (!g || g.id !== event.pointerId) return
    const point = pointOf(event)
    if (g.moving) {
      const lines = translate(g.base, selected, point[0] - g.path[0][0], point[1] - g.path[0][1])
      if (finish) {
        if (point[0] === g.path[0][0] && point[1] === g.path[0][1]) setSelected([])
        else remember(g.base)
      }
      change({ lines, stroke: null })
    } else {
      g.path.push(point)
      setOutline(finish ? [] : [...g.path])
      if (finish) setSelected(selectLines(g.base, g.path))
    }
    if (finish) gesture.current = null
  }
  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (posting || reading || gesture.current || latest.current.stroke || event.button !== 0) return
      if (lasso) {
        event.currentTarget.setPointerCapture(event.pointerId)
        gesture.current = { id: event.pointerId, base: latest.current.lines, path: [pointOf(event)], moving: selected.length > 0 }
        return
      }
      // 指やペンでは、字を打つ欄や HTML の版の枠から離れないことがあるので、離す（描いた後の ⌘／Ctrl＋Z が、ミニメモに効くように）
      const focused = document.activeElement
      if (isTypingField(focused) || focused?.tagName === 'IFRAME') (focused as HTMLElement).blur()
      send({ type: 'down', pointerId: event.pointerId, point: pointOf(event), pen: tool.kind === 'pen' ? { color: tool.color, width } : penOf(tool), canDraw: true, mainButton: event.button === 0, onMark: false })
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        send({ type: 'captureFailed', pointerId: event.pointerId })
      }
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => gesture.current ? moveSelection(event) : send({ type: 'move', pointerId: event.pointerId, point: pointOf(event) }),
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => gesture.current ? moveSelection(event, true) : send({ type: 'up', pointerId: event.pointerId, point: pointOf(event) }),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => {
      const g = gesture.current
      if (g?.id === event.pointerId) {
        gesture.current = null
        setOutline([])
        change({ lines: g.base, stroke: null })
      }
      send({ type: 'cancel', pointerId: event.pointerId })
    },
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => send({ type: 'leave', pointerId: event.pointerId, point: pointOf(event) }),
  }

  async function post() {
    const sent = latest.current.lines
    if (sent.length === 0 || posting) return
    if (reading || gesture.current || latest.current.stroke) return
    if (new Blob([JSON.stringify({ lines: sent })]).size > MAX_NOTICE_BYTES) {
      setMessage('一度に送る量が多すぎます。「もどす」で画像を減らしてください')
      return
    }
    setSending(sent)
    setMessage('')
    setPosted(false)
    try {
      await onPost(sent)
      past.current = []
      future.current = []
      setSelected([])
      change(afterPosted(latest.current, sent))
      setPosted(true)
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      if (reason === 'memo_full' || reason === 'solved') {
        past.current = []
        future.current = []
        setSelected([])
      }
      change(afterPostFailed(latest.current, sent, reason))
      setMessage(postFailedMessage(reason))
    } finally {
      setSending([])
    }
  }

  const size = selectionSize(drawing.lines, selected)
  const current = drawing.stroke?.line ?? null
  return (
    <section ref={root} className={styles.memo} data-part="mini-memo" aria-label={`気づき ${number} のミニメモ`}>
      <div className={styles.paper} {...handlers} data-part="memo-area">
        <MemoPicture lines={sketch} label={`気づき ${number} のミニメモの絵`}>
          {drawing.lines.map((line, index) => (
            <g key={index} className={selected.includes(index) ? styles.selected : undefined}><MemoLine line={line} /></g>
          ))}
          {outline.length > 1 && <polygon points={outline.map(([x,y]) => [x,y*.75].join(',')).join(' ')} stroke="#2a468a" strokeDasharray="2 1" strokeWidth=".5" fill="#407aff22" />}
          {current && <MemoLine line={current} />}
        </MemoPicture>
      </div>
      <div className={styles.tools} role="group" aria-label="ミニメモの道具" data-part="memo-tools">
        <button type="button" className={styles.undo} data-part="memo-undo" disabled={posting || !past.current.length} onClick={undo}>↶ もどす</button>
        <button type="button" className={styles.undo} disabled={posting || !future.current.length} onClick={() => historyStep(future.current, past.current)}>↷ やり直す</button>
        <button type="button" aria-pressed={!lasso && tool.kind === 'pen'} onClick={() => choosePen(ink)}>✎ ペン</button>
        <button type="button" aria-pressed={!lasso && tool.kind === 'eraser'} data-part="memo-eraser" className={styles.eraser} onClick={() => {
          if (gesture.current || latest.current.stroke) return
          setLasso(false)
          setSelected([])
          setTool({ kind: 'eraser' })
        }}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
            <path d="M3 13 14 2l8 8-11 11H7l-4-4a3 3 0 0 1 0-4Z" />
            <path d="m8 8 8 8M10 21h12" />
          </svg>
          消しゴム
        </button>
        <button type="button" aria-pressed={lasso} onClick={() => { if (gesture.current || latest.current.stroke) return; setLasso(true); setSelected([]) }}>◌ 投げ縄</button>
        {lasso && <>
          <button type="button" disabled={posting || reading || !size || size.minScale === 1} onClick={() => resize(.8)}>− 縮小</button>
          <button type="button" disabled={posting || reading || !size || size.maxScale === 1} onClick={() => resize(1.25)}>＋ 拡大</button>
        </>}
        <button type="button" disabled={posting || reading} onClick={() => fileInput.current?.click()}>＋ 画像挿入</button>
        <input hidden type="file" ref={fileInput} accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file && !gesture.current && !latest.current.stroke) void insert(file)
        }} />
      </div>
      {lasso && <small>{selected.length ? 'ドラッグで移動・ボタンで拡大縮小・タップで選択解除' : 'のせる前の線や画像を囲んでください'}</small>}
      {!lasso && tool.kind === 'pen' && <div className={styles.palette} role="group" aria-label="ペンの太さと色">
        {[1.5, 3, 7].map((n,i) => <button type="button" key={n} aria-label={['細い','ふつう','太い'][i]} aria-pressed={width === n} onClick={() => setWidth(n)}><span style={{height:n}} /></button>)}
        {memoColors.map(choice => <button type="button" key={choice.color} className={styles.color} style={{ background: choice.color }} aria-label={choice.name} aria-pressed={ink === choice.color} data-part="memo-color" onClick={() => choosePen(choice.color)} />)}
        <label className={styles.picker} style={{borderColor: ink}}>＋<input type="color" aria-label="好きな色" value={ink} onChange={event => choosePen(event.target.value)} /></label>
      </div>}
      <div className={styles.actions}>
          <button type="button" className={styles.post} data-part="memo-post" disabled={posting || reading || drawing.lines.length === 0} onClick={post}>
            のせる
          </button>
          <button type="button" className={styles.close} data-part="memo-close" aria-label="ミニメモをとじる" disabled={posting || reading} onClick={onClose}>
            とじる
          </button>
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
