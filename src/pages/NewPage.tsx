import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { HTML_TYPE, type HtmlWidth, IMAGE_TYPES, isHtmlWidth } from '../../shared/files.ts'
import { CreatePlaceError, createPlace } from '../api/places.ts'
import { readName } from '../name.ts'
import Stage from '../Stage.tsx'
import { afterChoose, afterFailed, beforeCreate, reviewPath } from './new-place.ts'
import styles from './new-page.module.css'

// 画面「新しく始める」。
// 画像を選んで場を作る動きは、決まり「場の作り方」。「選んだ時」「押した時」に何をするかの判断は、new-place.ts にある。
// HTML を選んで場を作る動きは、決まり「HTML の置き方」。知らせ先を入れて作ると、決まり「Discord への知らせ」で、知らせが出る。

export default function NewPage() {
  const navigate = useNavigate()
  const imageInput = useRef<HTMLInputElement>(null)
  const htmlInput = useRef<HTMLInputElement>(null)
  // HTML の出る幅（決まり「HTML の置き方」）。最初は、スマホの幅
  const [htmlWidth, setHtmlWidth] = useState<HtmlWidth>('phone')
  const [file, setFile] = useState<File | null>(null)
  const [message, setMessage] = useState('')
  const [creating, setCreating] = useState(false)
  // Discord の知らせ先（決まり「Discord への知らせ」）。入れなくてもよい
  const [discord, setDiscord] = useState('')

  // 送っている途中で、この画面を離れたら、送るのをやめる（後から、勝手にレビューの場へ飛ばないように）
  const sending = useRef<AbortController | null>(null)
  useEffect(() => () => sending.current?.abort(), [])

  // 画像を選んだ時も、HTML を選んだ時も、同じ判断（new-place.ts）を通す
  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0] ?? null
    // 同じファイルを、もう一度選べるように、空に戻す
    event.target.value = ''
    if (!chosen) return
    const next = afterChoose(chosen)
    setFile(next.file)
    setMessage(next.message)
  }

  function chooseWidth(event: ChangeEvent<HTMLInputElement>) {
    if (isHtmlWidth(event.target.value)) setHtmlWidth(event.target.value)
  }

  async function create() {
    // 端末が覚えている名前（決まり「名前を入れる」）を、場を作った人にする
    const step = beforeCreate(file, readName() ?? '', discord)
    if (step.do === 'show') {
      setMessage(step.message)
      return
    }
    if (step.do === 'go') {
      // 名前を入れたら、この画面に戻る
      navigate(step.to, { state: { from: '/new' } })
      return
    }
    const controller = new AbortController()
    sending.current = controller
    setCreating(true)
    setMessage('')
    try {
      const placeId = await createPlace(step.file, step.name, controller.signal, htmlWidth, discord)
      if (controller.signal.aborted) return
      navigate(reviewPath(placeId))
    } catch (error) {
      if (controller.signal.aborted) return
      const failed = afterFailed(error instanceof CreatePlaceError ? error.reason : '')
      if (!failed.keepFile) setFile(null)
      setMessage(failed.message)
      setCreating(false)
    }
  }

  return (
    <main data-screen="new" className={styles.page}>
      <title>新しく始める</title>
      <Stage label="新しく始める">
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
            onChange={chooseFile}
          />
          <button type="button" data-part="choose-html" onClick={() => htmlInput.current?.click()} disabled={creating}>
            HTML を選ぶ
          </button>
          <input ref={htmlInput} type="file" accept={`${HTML_TYPE},.html,.htm`} hidden data-part="html-file" onChange={chooseFile} />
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
            <input type="radio" name="html-width" value="phone" checked={htmlWidth === 'phone'} onChange={chooseWidth} />
            スマホの幅
          </label>
          <label>
            <input type="radio" name="html-width" value="pc" checked={htmlWidth === 'pc'} onChange={chooseWidth} />
            PC の幅
          </label>
        </fieldset>

        <label className={styles.field}>
          Discord の知らせ先
          <input
            type="url"
            name="discord"
            data-part="discord"
            placeholder="https://discord.com/api/webhooks/…"
            autoComplete="off"
            value={discord}
            onChange={(event) => setDiscord(event.target.value)}
            disabled={creating}
          />
        </label>

        <p className={styles.message} role="alert" data-part="message">
          {message}
        </p>

        <section className={styles.actions} aria-label="進む・戻る">
          <Link to="/" className={`${styles.linkButton} ${styles.back}`} data-part="back">
            戻る
          </Link>
          <button type="button" className={styles.create} data-part="create-place" onClick={create} disabled={creating}>
            場を作る
          </button>
        </section>
      </Stage>
    </main>
  )
}
