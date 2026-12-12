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
      aria-pressed={on}
      onClick={() => {
        setSound(!on)
        setOn(!on)
      }}
    >
      音 <span aria-hidden="true">{on ? '入' : '切'}</span>
    </button>
  )
}
