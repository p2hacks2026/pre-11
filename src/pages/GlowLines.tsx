import { type RefObject, useEffect, useRef, useState } from 'react'
import { type Box, type GlowLine, type MeasuredVersion, glowLines } from './review-glow.ts'
import styles from './review-page.module.css'

// 決まり「光る線」。版が並ぶ面の上に重ねる線の層。面の中の座標で描くので、面を送ると、画面とカードと一緒に動く。
// 2本の指で広げるのは、ブラウザが全体を大きくするだけなので、線もそのまま一緒に大きくなる。
// 印やカードが動いた時（HTML の中身を送った、画像が読めた、カードが増えた、幅が変わった）は、測り直す

type Props = { board: RefObject<HTMLElement | null> }

/** 面の中の座標に直した、要素の四角 */
function boxIn(element: Element, origin: { left: number; top: number }): Box {
  const rect = element.getBoundingClientRect()
  return { left: rect.left - origin.left, top: rect.top - origin.top, right: rect.right - origin.left, bottom: rect.bottom - origin.top }
}

/** 面の中の、版ごとの印とカードを測る */
function measure(board: HTMLElement, layer: SVGSVGElement | null): { lines: GlowLine[]; width: number; height: number } {
  const rect = board.getBoundingClientRect()
  // 面を送った分を足して、送っても変わらない座標にする
  const origin = { left: rect.left + board.clientLeft - board.scrollLeft, top: rect.top + board.clientTop - board.scrollTop }
  const versions: MeasuredVersion[] = [...board.querySelectorAll('[data-part="version"]')].flatMap((version) => {
    const screen = version.querySelector('[data-part="version-screen"]')
    if (!screen) return []
    return [
      {
        screen: boxIn(screen, origin),
        marks: [...version.querySelectorAll<HTMLElement>('[data-part="mark"][data-notice]')].map((mark) => {
          // 印の電球の真ん中。電球が無い時は、印の真ん中
          const box = boxIn(mark.querySelector('img') ?? mark, origin)
          return { notice: Number(mark.dataset.notice), lit: mark.dataset.lit === 'true', at: [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as [number, number] }
        }),
        cards: [...version.querySelectorAll<HTMLElement>('[data-part="card"][data-notice]')].map((card) => ({
          notice: Number(card.dataset.notice),
          lit: card.querySelector<HTMLElement>('[data-part="card-bulb"]')?.dataset.lit === 'true',
          side: card.dataset.side === 'right' ? ('right' as const) : ('left' as const),
          box: boxIn(card, origin),
        })),
      },
    ]
  })
  // 面の中身の大きさ。層そのものの大きさを数えないように、測る間だけ、層を 0 にする（面が狭くなった時に、層が面を広げたままにしない）
  if (layer) {
    layer.style.width = '0'
    layer.style.height = '0'
  }
  const size = { width: board.scrollWidth, height: board.scrollHeight }
  if (layer) {
    layer.style.width = ''
    layer.style.height = ''
  }
  return { lines: glowLines(versions), ...size }
}

export default function GlowLines({ board }: Props) {
  const [shown, setShown] = useState<{ lines: GlowLine[]; width: number; height: number }>({ lines: [], width: 0, height: 0 })
  const layer = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const element = board.current
    if (!element) return
    let frame = 0
    let last = ''
    const update = () => {
      frame = 0
      // 後から足された版やカードの大きさも見る（同じ物を2度見ても、1つと数える）
      for (const child of element.querySelectorAll('[data-part="version"], [data-part="version-screen"], [data-part="cards"]')) sizes.observe(child)
      const next = measure(element, layer.current)
      // 変わった時だけ描き直す（描き直しで、また測り直さないように）
      const key = JSON.stringify(next)
      if (key === last) return
      last = key
      setShown(next)
    }
    const later = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const sizes = new ResizeObserver(later)
    sizes.observe(element)
    update()
    // 印とカードの出入り、HTML の中身を送った時の層の動き（style）、画像が読めた時の大きさ
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => !layer.current?.contains(record.target))) later()
    })
    mutations.observe(element, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'data-lit', 'data-side', 'src'] })
    // 画像は、読めて大きさが決まった時に、もう1度測る
    element.addEventListener('load', later, true)
    window.addEventListener('resize', later)
    return () => {
      cancelAnimationFrame(frame)
      mutations.disconnect()
      sizes.disconnect()
      element.removeEventListener('load', later, true)
      window.removeEventListener('resize', later)
    }
  }, [board])

  return (
    <svg
      ref={layer}
      className={styles.glowLayer}
      data-part="glow-lines"
      width={shown.width}
      height={shown.height}
      viewBox={`0 0 ${shown.width || 1} ${shown.height || 1}`}
      aria-hidden="true"
    >
      <defs>
        {/* ぼかしの強い光（明るい色の線に、ぼかした光を重ねる） */}
        <filter id="glow-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
      </defs>
      {shown.lines.map((line) =>
        line.lit ? (
          <g key={line.key} data-part="glow-line" data-kind={line.kind} data-lit="true">
            <path d={line.d} className={styles.glowHalo} filter="url(#glow-blur)" />
            <path d={line.d} className={styles.glowCore} />
          </g>
        ) : (
          <g key={line.key} data-part="glow-line" data-kind={line.kind} data-lit="false">
            {/* 明るい下地に、暗い点線を重ねる（紙の上でも、暗い画面の上でも見える） */}
            <path d={line.d} className={styles.plainUnder} />
            <path d={line.d} className={styles.plainLine} />
          </g>
        ),
      )}
    </svg>
  )
}
