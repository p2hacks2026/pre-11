import { type ReactNode, useEffect, useRef } from 'react'

/**
 * カードのボタンが並ぶ所。全部が1行に収まる時に、印（data-oneline）を付ける（「解決」を右の端に置くのは、その時だけ）。
 * 折り返したかは CSS では分からないので、最初と最後のボタンの高さが同じかを見る。
 */
export default function CardTools({ className, children }: { className: string; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = row.current
    if (!element) return
    const look = () => {
      const first = element.firstElementChild as HTMLElement | null
      const last = element.lastElementChild as HTMLElement | null
      element.dataset.oneline = String(first?.offsetTop === last?.offsetTop)
    }
    look()
    const resized = new ResizeObserver(look)
    resized.observe(element)
    return () => resized.disconnect()
  })
  return (
    <div ref={row} className={className} data-part="card-tools">
      {children}
    </div>
  )
}
