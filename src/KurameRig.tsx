import { useEffect, useRef, useState } from 'react'
import guide from '../design/guide-full.png'
import styles from './kurame-rig/kurame-rig.module.css'
import { startRig } from './kurame-rig/start-rig.ts'

// 案内役「くらめちゃん」の立ち絵（決まり「案内役」）。「新しく始める」「GitHub から選ぶ」（Stage.tsx）と「使い方」（HelpPage.tsx）で使う。
// いつも、止まった立ち絵（design/guide-full.png の img。読み上げは alt）を置く。場所と大きさは、これが決める。
// ブラウザで、動く立ち絵（src/kurame-rig/kurame.js。utilizing design/guide-rig.webp）が描けたら、img を見えなくして（場所は取ったまま）、箱より少し広い canvas を重ねる。
// 動きを減らす設定の時と、動く立ち絵を出せない時（canvas が使えない、読み込みに失敗、mount が例外）は、止まった絵のまま。
// HTML 1枚にする道（VITE_SCREENS）では、kurame.js と絵を読まない（HTML が大きくならないように）。
// 押しても、なでても、画面は移らず、何も残さず、通信もしない。
export default function KurameRig({ className, alt, width, height }: { className?: string; alt: string; width: number; height: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)

  useEffect(() => {
    const element = box.current
    // import.meta.env.VITE_SCREENS は、ふつうの組み立てでは ''（vite.config.ts）。立っている時は、この先の import() ごと外れる
    if (import.meta.env.VITE_SCREENS || !element) return
    return startRig(
      element,
      {
        matchMedia: typeof matchMedia === 'function' ? matchMedia.bind(window) : undefined,
        createCanvas: () => {
          const canvas = document.createElement('canvas')
          return typeof canvas.getContext === 'function' ? canvas : null
        },
        load: async () => (await import('./kurame-rig/load.ts')).loadKurame(),
        track: window,
        canvasClassName: styles.canvas,
      },
      setOn,
    )
  }, [])

  return (
    <div ref={box} className={[styles.rig, on ? styles.on : '', className ?? ''].filter(Boolean).join(' ')}>
      <img className={styles.still} src={guide} alt={alt} width={width} height={height} />
    </div>
  )
}
