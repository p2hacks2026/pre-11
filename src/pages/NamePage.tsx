import { type FormEvent, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { checkName, nameMaxLength, saveName } from '../name.ts'
import AppIntro from './AppIntro.tsx'
import styles from './name-page.module.css'

// 「入る」の後の行き先。開こうとした画面（RequireName が渡す from）があれば、そこ。無ければ、はじめ
// 同じサイトの中の行き先（/ で始まり、// で始まらない）だけを使う
const destination = (state: unknown): string => {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const { from } = state
    if (typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')) return from
  }
  return '/'
}

// 開こうとした画面に、持って戻る物（新しく始める画面が、選んだ物を back に入れて渡す）
const carried = (state: unknown): unknown => (state as { back?: unknown } | null)?.back ?? null

// 画面「名前を入れる」。並びと見た目は、仮。
// 決まり「名前を入れる」: 空の時は進まず断る。20文字まで。入れた名前は、端末が覚える。
export default function NamePage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')

  const enter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const checked = checkName(name)
    if (!checked.ok) {
      setMessage(checked.message)
      return
    }
    saveName(checked.name)
    navigate(destination(location.state), { replace: true, state: carried(location.state) })
  }

  return (
    <main data-screen="name" className={styles.page}>
      <title>名前を入れる | くらメモ！</title>

      <AppIntro />

      <form className={styles.form} onSubmit={enter} noValidate>
        <label className={styles.field}>
          名前
          <input
            type="text"
            name="name"
            data-part="name"
            maxLength={nameMaxLength}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setMessage('')
            }}
            aria-invalid={message !== ''}
            aria-describedby="name-message"
          />
        </label>

        <p id="name-message" className={styles.message} data-part="name-message" role="alert">
          {message}
        </p>

        <button type="submit" data-part="enter">
          入る
        </button>
      </form>
    </main>
  )
}
