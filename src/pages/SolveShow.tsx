import { useEffect, useRef } from 'react'
import { HTML_TYPE } from '../../shared/files.ts'
import { screenOfAfter, screenOfVersion } from '../api/places.ts'
import { BulbMark } from './Bulb.tsx'
import { SHOW_MS } from './review-solve.ts'
import type { Solved } from './SolveFlow.tsx'
import SolveScreen from './SolveScreen.tsx'
import styles from './solve.module.css'
import { useFileUrl } from './use-file-url.ts'

// 解決の演出（決まり「解決した後」）。前の画面と修正後の画面が並び、真ん中で電球が大きく明るく光り、「解決した!!!」と出る。
// 「とじる」を押すか、数秒たつと消える。解決にした人の画面だけに出る。

export default function SolveShow({ done, onClose }: { done: Solved; onClose: () => void }) {
  const url = useFileUrl(done.after.file, done.after.kind === 'html' ? HTML_TYPE : done.after.file.type)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    button.current?.focus({ preventScroll: true })
    const timer = setTimeout(() => close.current(), SHOW_MS)
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('keydown', onKey)
    }
  }, [])
  return (
    <div className={styles.show} role="dialog" aria-modal="true" aria-labelledby="solve-show-heading" data-part="solve-show">
      <h2 id="solve-show-heading" className={styles.shout}>
        解決した!!!
      </h2>
      <div className={styles.stage}>
        <SolveScreen side="before" caption="前" src={done.before.fileUrl} kind={done.before.kind === 'html' ? 'html' : 'image'} htmlWidth={done.before.htmlWidth} screen={screenOfVersion(done.before)} />
        <div className={styles.shine} data-part="solve-shine">
          <span className={styles.rays} aria-hidden="true" />
          <BulbMark lit size={96} />
        </div>
        <SolveScreen side="after" caption="修正後" src={url} kind={done.after.kind} htmlWidth={done.after.htmlWidth} screen={screenOfAfter(done.after)} />
      </div>
      <button ref={button} type="button" className={styles.close} data-part="solve-show-close" onClick={onClose}>
        とじる
      </button>
    </div>
  )
}
