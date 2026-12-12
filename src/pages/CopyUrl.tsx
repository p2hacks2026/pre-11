import { useEffect, useRef, useState } from 'react'
import { copyMessageMs, copyMessages, copyUrl } from './copy-url.ts'
import styles from './copy-url.module.css'

/**
 * 上の帯の、場の URL の隣の「コピー」（決まり「場の URL と合言葉」）。
 * 押すと、url（場の URL だけ。合言葉は渡さない）がクリップボードに入り、ボタンの隣に「コピーしました」が2秒出る。
 * 入れられなかった時は、「コピーできませんでした」が2秒出る。文の置き場所（role="status"）は、いつも置いておく（読み上げに伝わるように）。
 */
export default function CopyUrl({ url }: { url: string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // 押した回数。続けて押した時に、先に押した方の答えが後から届いても、新しい方だけを出す
  const presses = useRef(0)
  const gone = useRef(false)
  // 押す度に、2秒を数え直す。離れた後は、数えない
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      clearTimeout(timer.current)
    }
  }, [])

  async function copy() {
    const mine = ++presses.current
    const copied = await copyUrl(url, typeof navigator === 'undefined' ? undefined : navigator.clipboard)
    if (gone.current || mine !== presses.current) return
    clearTimeout(timer.current)
    setResult(copied ? 'copied' : 'failed')
    timer.current = setTimeout(() => setResult(null), copyMessageMs)
  }

  return (
    <>
      <button type="button" className={styles.button} data-part="place-url-copy" aria-label="場の URL をコピー" onClick={() => void copy()}>
        コピー
      </button>
      <span className={styles.status} role="status" data-part="place-url-copy-message" data-result={result ?? undefined}>
        {result ? copyMessages[result] : ''}
      </span>
    </>
  )
}
