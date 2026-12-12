import { useEffect, useRef, useState } from 'react'
import { copyMessageMs, copyMessages, copyUrl } from './copy-url.ts'

/**
 * 「コピー」ボタンと、結果の文（決まり「場の URL と合言葉」の「コピー」）。場の URL の隣（CopyUrl）と、
 * くらめちゃんの提案・相談の案（決まり「くらめちゃんの提案」「くらめちゃんに相談」）で、同じ仕組みを使う。
 * 押すと、text が文字としてクリップボードに入り、ボタンの隣に「コピーしました」が2秒出る。
 * 入れられなかった時は、「コピーできませんでした」が2秒出る。文の置き場所（role="status"）は、いつも置いておく（読み上げに伝わるように）。
 */
type Props = {
  /** 押した時に、クリップボードに入れる文字 */
  text: string
  /** data-part（文の置き場所は「<part>-message」） */
  part: string
  /** ボタンの名前（見える文字「コピー」を含める） */
  label: string
  buttonClass?: string
  statusClass?: string
}

export default function CopyButton({ text, part, label, buttonClass, statusClass }: Props) {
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
    const copied = await copyUrl(text, typeof navigator === 'undefined' ? undefined : navigator.clipboard)
    if (gone.current || mine !== presses.current) return
    clearTimeout(timer.current)
    setResult(copied ? 'copied' : 'failed')
    timer.current = setTimeout(() => setResult(null), copyMessageMs)
  }

  return (
    <>
      <button type="button" className={buttonClass} data-part={part} aria-label={label} onClick={() => void copy()}>
        コピー
      </button>
      <span className={statusClass} role="status" data-part={`${part}-message`} data-result={result ?? undefined}>
        {result ? copyMessages[result] : ''}
      </span>
    </>
  )
}
