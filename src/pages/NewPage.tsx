import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { IMAGE_TYPES } from '../../shared/files.ts'
import { CreatePlaceError, createPlace } from '../api/places.ts'
import { messages, refuseReason } from './new-place.ts'
import styles from './new-page.module.css'

// 画面「新しく始める」。
// 画像を選んで場を作る動きは、決まり「場の作り方」。
// 選んだ HTML を出す動き、知らせを出す動きは、それぞれの決まりの Issue で付ける。

// 端末が覚えている名前を読む。
// TODO(#13): 決まり「名前を入れる」が main に入ったら、そこでの覚え方に合わせる。
function readName(): string {
  return window.localStorage.getItem('name')?.trim() ?? ''
}

export default function NewPage() {
  const navigate = useNavigate()
  const imageInput = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [creating, setCreating] = useState(false)

  // 送っている途中で、この画面を離れたら、送るのをやめる（後から、勝手にレビューの場へ飛ばないように）
  const sending = useRef<AbortController | null>(null)
  useEffect(() => () => sending.current?.abort(), [])

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0] ?? null
    // 同じファイルを、もう一度選べるように、空に戻す
    event.target.value = ''
    if (!chosen) return
    const reason = refuseReason(chosen)
    // 受け取れないファイルは、選んだ物にしない（上限より大きい時は、「ファイルが大きすぎます」と出る）
    setFile(reason ? null : chosen)
    setMessage(reason ?? '')
  }

  async function create() {
    const reason = refuseReason(file)
    if (reason || !file) {
      setMessage(reason ?? messages.nothingChosen)
      return
    }
    const name = readName()
    if (!name) {
      // 名前を入れていない端末は、名前を入れる画面へ
      navigate('/name')
      return
    }
    const controller = new AbortController()
    sending.current = controller
    setCreating(true)
    setMessage('')
    try {
      const placeId = await createPlace(file, name, controller.signal)
      if (controller.signal.aborted) return
      navigate(`/review/${encodeURIComponent(placeId)}`)
    } catch (error) {
      if (controller.signal.aborted) return
      const reason = error instanceof CreatePlaceError ? error.reason : ''
      if (reason === 'too_large') {
        setMessage(messages.tooLarge)
      } else if (reason === 'unsupported_type') {
        // 中身が画像でなかった時は、選んでいない形に戻す
        setFile(null)
        setMessage(messages.nothingChosen)
      } else {
        setMessage(messages.failed)
      }
      setCreating(false)
    }
  }

  return (
    <main data-screen="new" className={styles.page}>
      <title>新しく始める</title>

      <section className={styles.choose} aria-label="画面を選ぶ">
        <button type="button" data-part="choose-image" onClick={() => imageInput.current?.click()} disabled={creating}>
          画像を選ぶ
        </button>
        <input
          ref={imageInput}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          hidden
          data-part="image-file"
          onChange={chooseImage}
        />
        <button type="button" data-part="choose-html">
          HTML を選ぶ
        </button>
        <Link to="/github" className={styles.linkButton} data-part="choose-github">
          GitHub から取り込む
        </Link>
      </section>

      <dl className={styles.chosen}>
        <dt>選んだ物の名前</dt>
        <dd data-part="chosen-name">{file?.name}</dd>
      </dl>

      <p className={styles.note} data-part="html-note">
        ほかのファイルを読む HTML は、崩れて出ることがあります
      </p>

      <fieldset className={styles.group} data-part="html-width">
        <legend>HTML の幅</legend>
        <label>
          <input type="radio" name="html-width" value="phone" defaultChecked />
          スマホの幅
        </label>
        <label>
          <input type="radio" name="html-width" value="pc" />
          PC の幅
        </label>
      </fieldset>

      <label className={styles.field}>
        Discord の知らせ先
        <input type="text" name="discord" data-part="discord" />
      </label>

      <p className={styles.message} role="alert" data-part="message">
        {message}
      </p>

      <section className={styles.actions} aria-label="進む・戻る">
        <button type="button" data-part="create-place" onClick={create} disabled={creating}>
          場を作る
        </button>
        <Link to="/" className={styles.linkButton} data-part="back">
          戻る
        </Link>
      </section>
    </main>
  )
}
