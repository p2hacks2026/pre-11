import { useEffect, useState } from 'react'
import { setSound, soundOn, unlockSound } from '../sound.ts'
import styles from './sound-toggle.module.css'

// レビューの場の上の帯の「音」（決まり「効果音」）。入・切。初めは切。端末が覚える（src/sound.ts）

export default function SoundToggle({ className }: { className?: string }) {
  const [on, setOn] = useState(soundOn)
  // 前に入にしていた時、最初の操作で、音の出し元を用意する
  useEffect(unlockSound, [])
  return (
    <button
      type="button"
      className={[className, styles.toggle].filter(Boolean).join(' ')}
      data-part="sound-toggle"
      aria-label="音"
      aria-pressed={on}
      onClick={() => {
        setSound(!on)
        setOn(!on)
      }}
    >
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9h4l5-4v14l-5-4H3z" />
        <path d={on ? 'M16 8q4 4 0 8M19 5q7 7 0 14' : 'M16 9l6 6m0-6-6 6'} />
      </svg>
      <span aria-hidden="true">{on ? '入' : '切'}</span>
    </button>
  )
}
