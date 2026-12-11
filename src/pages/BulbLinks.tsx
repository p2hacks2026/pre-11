import { type RefObject, useEffect, useState } from 'react'
import styles from './review-page.module.css'

// 電球とカードをつなぐ線（決まり「レビューの場の並び」。幅が広い時だけ。見た目は、「まだ決めていないこと」の仮の答え
// 「主の色の細い線。目立つ見た目の時は、太くなる。光らせない」。目立たない線は、薄くもする）。
// 線は、作業の面（work）の上に重ねた SVG に描く。電球と カードの所は、画面の上の位置を測って決める。
// 画面やカードの列を送った時、大きさが変わった時、電球やカードが増えた時に、測り直す。
// 幅が狭い時（カードが画面の下に並ぶ時）は、描かない。

type Link = { number: number; d: string }

/** 電球の真ん中から、カードの左の辺へ、横向きに曲がる線。カードの列の外に出た所は、列の上と下の端に寄せる */
function linkPath(bulb: DOMRect, card: DOMRect, view: DOMRect, origin: DOMRect): string {
  const x1 = bulb.left + bulb.width / 2 - origin.left
  const y1 = bulb.top + bulb.height / 2 - origin.top
  const cardY = Math.min(Math.max(card.top + Math.min(32, card.height / 2), view.top + 6), view.bottom - 6)
  const x2 = card.left - origin.left
  const y2 = cardY - origin.top
  const mid = (x1 + x2) / 2
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} C${mid.toFixed(1)} ${y1.toFixed(1)} ${mid.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

export default function BulbLinks({ work, hot }: { work: RefObject<HTMLElement | null>; hot: number | null }) {
  const [links, setLinks] = useState<Link[]>([])
  useEffect(() => {
    const element = work.current
    if (!element) return
    let frame = 0
    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const origin = element.getBoundingClientRect()
        const list = element.querySelector('[data-part="cards"]')
        const screen = element.querySelector('[data-part="screen"]')
        if (!list || !screen) return setLinks([])
        const view = list.getBoundingClientRect()
        const screenBox = screen.getBoundingClientRect()
        // カードが画面の右に無い時（幅が狭くて、下に並ぶ時）は、線を描かない
        if (view.left < screenBox.right) return setLinks([])
        const next: Link[] = []
        for (const bulb of element.querySelectorAll<HTMLElement>('[data-part="bulb"][data-notice]')) {
          const number = Number(bulb.dataset.notice)
          // 線は、開いたカードにだけ
          const card = list.querySelector(`[data-part="card"][data-notice="${number}"]:not([hidden])`)
          if (!card) continue
          const bulbBox = bulb.getBoundingClientRect()
          // 画面を送って、見えない所へ行った電球は、つながない
          if (bulbBox.bottom < screenBox.top || bulbBox.top > screenBox.bottom || bulbBox.right < screenBox.left || bulbBox.left > screenBox.right) continue
          next.push({ number, d: linkPath(bulbBox, card.getBoundingClientRect(), view, origin) })
        }
        setLinks(next)
      })
    }
    measure()
    // 画面（画像の版）とカードの列を送った時。送る所は中にいくつもあるので、拾う所で全部受ける
    element.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    const resized = new ResizeObserver(measure)
    resized.observe(element)
    // 電球やカードが増えた時と、HTML の版の中身を送って、電球の層が動いた時（style が変わる）
    const changed = new MutationObserver(measure)
    changed.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'data-notice', 'hidden'] })
    // 画像が読めて、大きさが決まった時
    element.addEventListener('load', measure, true)
    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('scroll', measure, true)
      element.removeEventListener('load', measure, true)
      window.removeEventListener('resize', measure)
      resized.disconnect()
      changed.disconnect()
    }
  }, [work])

  return (
    <svg className={styles.links} data-part="bulb-links" aria-hidden="true">
      {links.map((link) => (
        <path key={link.number} d={link.d} data-part="bulb-link" data-notice={link.number} data-hot={hot === link.number} />
      ))}
    </svg>
  )
}
