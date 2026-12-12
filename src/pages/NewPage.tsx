import { type ChangeEvent, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { HTML_TYPE, type HtmlWidth, IMAGE_TYPES, fileTypeOf, isHtmlWidth } from '../../shared/files.ts'
import { isFolderPath, isKotlinSource, sourceName } from '../../shared/github.ts'
import { GithubError } from '../api/github.ts'
import { CreatePlaceError, createPlace, fetchPlace } from '../api/places.ts'
import { KotlinError, kotlinToVersionFile } from '../kotlin/to-version.ts'
import { ProcessingError, processingToVersionFile } from '../processing/to-version.ts'
import { readName } from '../name.ts'
import Stage from '../Stage.tsx'
import { afterChoose, afterFailed, backPath, beforeCreate, firstPlaceOf, fromPlaceOf, githubChoiceOf, githubPlaceholder, holdDiscord, keptWidthOf, latestWidthOf, newPath, readHeldDiscord, refuseKotlinReason, refuseNewReason, refuseProcessingReason, reviewPath } from './new-place.ts'
import { ImportError, PartialError, createGithubPlaces, readGithubScreens } from './github-places.ts'
import styles from './new-page.module.css'
import { buildingText } from './web-build.ts'

// 画面「新しく始める」。
// 画像を選んで場を作る動きは、決まり「場の作り方」。「選んだ時」「押した時」に何をするかの判断は、new-place.ts にある。
// HTML を選んで場を作る動きは、決まり「HTML の置き方」。知らせ先を入れて作ると、決まり「Discord への知らせ」で、知らせが出る。
// Kotlin（zip か .kt）は、「場を作る」を押した時に、端末の中で HTML にまとめて送る（決まり「Kotlin の取り込み」）。
// Processing（.pde か zip）も、「場を作る」を押した時に、端末の中で HTML にまとめて送る（決まり「Processing の取り込み」）。幅は、HTML と同じに選べる。
// GitHub から選んだファイル（Kotlin はフォルダも）は、GitHub から選ぶ画面から、出どころ（リポジトリ、ブランチ、場所）を持って戻ってくる。
// 中身は、「場を作る」を押した時に読む（決まり「ファイルを選ぶ」: 場を作る時に、その時のファイルの中身が版になる）。
// いくつも選んだ時は、全部読めてから、ファイルごとに場を作ってつなげる（github-places.ts）。
// Web のアプリのフォルダがある時は、組み立てを待つ間、「◯◯ を組み立てています（1〜3分）」を出す（決まり「Web のアプリの組み立て」）。「戻る」で離れると、待つのをやめる。
// レビューの場の「＋」から来た時（`?from=元の場`）は、できた場が元の場とつながる（決まり「タブ」）。Discord の欄は出さず、元の場の知らせ先を使う。「戻る」は、元のレビューの場へ。
// HTML の幅は、元の場のいちばん新しい版の幅から始まる。
// 名前を入れる画面をはさむ時は、GitHub から選んだファイル・幅・知らせ先を持って行き、戻ってきた時に、そのまま出す（端末で選んだファイルは、持って行けない）。

/** 「場を作る」を押してから、場が開くまで出す文 */
export const CREATING_NOTE = '場を作っています…'

export default function NewPage() {
  const navigate = useNavigate()
  const location = useLocation()
  // レビューの場の「＋」から来た時の、元の場（決まり「タブ」）。来ていない時は null
  const from = fromPlaceOf(location.search)
  const imageInput = useRef<HTMLInputElement>(null)
  const htmlInput = useRef<HTMLInputElement>(null)
  const kotlinInput = useRef<HTMLInputElement>(null)
  const processingInput = useRef<HTMLInputElement>(null)
  // 名前を入れる画面をはさんで戻ってきた時の、自分で選んでいた幅
  const [keptWidth] = useState(() => keptWidthOf(location.state))
  // HTML の出る幅（決まり「HTML の置き方」）。最初は、スマホの幅（「＋」から来た時は、元の場の幅）
  const [htmlWidth, setHtmlWidth] = useState<HtmlWidth>(keptWidth ?? 'phone')
  // 自分で選んだ幅は、元の場の幅で上書きしない
  const widthChosen = useRef(keptWidth !== null)
  const originWidth = useRef<Promise<HtmlWidth | null>>(Promise.resolve(null))
  useEffect(() => {
    if (!from) return
    // 読めない時は、スマホの幅のまま（場は作れる）
    originWidth.current = fetchPlace(from).then(latestWidthOf, () => null)
    void originWidth.current.then((width) => {
      if (width && !widthChosen.current) setHtmlWidth(width)
    })
  }, [from])
  const [file, setFile] = useState<File | null>(null)
  // 端末のファイルを、どのボタンで選んだか（zip は、Kotlin にも Processing にもなるので、選んだボタンで決まる）
  const [fileKind, setFileKind] = useState<'kotlin' | 'processing' | null>(null)
  // GitHub から選んだファイルの出どころ（一覧の順）。端末のファイルを選ぶと、消える
  const [github, setGithub] = useState(() => githubChoiceOf(location.state))
  // 場を作る途中で失敗した後の、やり直し。残りを作り終えた時も、1つ目のファイルの場を出す（決まり「場の作り方」）
  const [first, setFirst] = useState(() => firstPlaceOf(location.state))
  const [message, setMessage] = useState('')
  const [creating, setCreating] = useState(false)
  // 組み立てを待つ間の文。待っていない時は ''
  const [building, setBuilding] = useState('')
  // Discord の知らせ先（決まり「Discord への知らせ」）。入れなくてもよい
  const [discord, setDiscord] = useState(readHeldDiscord)
  useEffect(() => holdDiscord(''), [])

  // 送っている途中で、この画面を離れたら、送るのをやめる（後から、勝手にレビューの場へ飛ばないように）
  const sending = useRef<AbortController | null>(null)
  useEffect(() => () => sending.current?.abort(), [])

  // 選んだ物が Kotlin か。Kotlin の時は、HTML の幅は選べず、スマホの幅
  const kotlin = github.length > 0 ? github.every(isKotlinSource) : file !== null && fileKind === 'kotlin'
  // 端末で選んだ物が Processing か。幅は、HTML と同じに選べる
  const processing = github.length === 0 && file !== null && fileKind === 'processing'

  // 画像を選んだ時も、HTML を選んだ時も、同じ判断（new-place.ts）を通す。Kotlin は、受け取れる名前が違う
  function chooseFile(event: ChangeEvent<HTMLInputElement>, refuse = refuseNewReason, kind: 'kotlin' | 'processing' | null = null) {
    const chosen = event.target.files?.[0] ?? null
    // 同じファイルを、もう一度選べるように、空に戻す
    event.target.value = ''
    if (!chosen) return
    const next = afterChoose(chosen, refuse)
    setFile(next.file)
    setFileKind(kind)
    setGithub([])
    setFirst(null)
    setMessage(next.message)
  }

  function chooseWidth(event: ChangeEvent<HTMLInputElement>) {
    if (isHtmlWidth(event.target.value)) setHtmlWidth(event.target.value)
  }

  // もう選ばれている幅を押した時は、change が出ないので、押した事で「自分で選んだ」とする
  function markWidthChosen() {
    widthChosen.current = true
  }

  async function create() {
    // 端末が覚えている名前（決まり「名前を入れる」）を、場を作った人にする。
    // GitHub から選んだ時は、中身を読む前に、種類と名前と知らせ先を確かめる
    // GitHub の Kotlin と Processing と Web のアプリは、一覧で選べた物なので、中身は読んだ時に確かめる
    const chosen = github.length > 0 ? githubPlaceholder(github[0]) : file
    const refuse = github.length > 0 && (isKotlinSource(github[0]) || isFolderPath(github[0].path)) ? () => null : github.length === 0 && kotlin ? refuseKotlinReason : processing ? refuseProcessingReason : refuseNewReason
    const step = beforeCreate(chosen, readName() ?? '', from ? '' : discord, refuse)
    if (step.do === 'show') {
      setMessage(step.message)
      return
    }
    if (step.do === 'go') {
      // 名前を入れたら、この画面に戻る。選んだ物は、back に入れて持って行く
      holdDiscord(discord)
      navigate(step.to, { state: { from: newPath(from), back: { github, htmlWidth: widthChosen.current ? htmlWidth : null } } })
      return
    }
    const controller = new AbortController()
    sending.current = controller
    setCreating(true)
    setMessage('')
    // 元の場の幅を読み終わる前に押した時も、元の場の幅で作る
    const widthFor = async (html: boolean) => (html && !widthChosen.current ? ((await originWidth.current) ?? htmlWidth) : htmlWidth)
    // 残りを、そのままやり直す時だけ（選び直した時は、新しい取り込み）
    const resumed = github.length > 0 ? first : null
    try {
      let placeId: string
      if (github.length > 0) {
        // GitHub のファイルの、今の中身を全部読んでから、場を作る（ログインした人のトークンで、Worker が読む）
        if (github.some((source) => source.webApp)) setBuilding(buildingText(github.map(sourceName)))
        const screens = await readGithubScreens(github, controller.signal, () => setBuilding(''))
        const width = await widthFor(screens.some((screen) => !screen.kotlin && fileTypeOf(screen.file) === HTML_TYPE))
        placeId = await createGithubPlaces(screens, { name: step.name, htmlWidth: width, discord, from, signal: controller.signal })
      } else {
        if (!file) throw new CreatePlaceError('failed')
        // Kotlin は、まとめた HTML を版にする。動かせない時は、場を作らない
        // Processing も同じ。まとめた HTML は、HTML の版として送る（幅は、HTML と同じに選べる）
        const sendFile = kotlin ? await kotlinToVersionFile(file, { signal: controller.signal }) : processing ? await processingToVersionFile(file, { signal: controller.signal }) : file
        // 画像と Kotlin は、幅を使わないので、待たない
        const width = kotlin ? 'phone' : await widthFor(fileTypeOf(sendFile) === HTML_TYPE)
        placeId = await createPlace(sendFile, step.name, controller.signal, width, from ? '' : discord, null, from)
      }
      if (controller.signal.aborted) return
      navigate(reviewPath(resumed ?? placeId))
    } catch (error) {
      if (controller.signal.aborted) return
      setBuilding('')
      if (error instanceof KotlinError || error instanceof ProcessingError || error instanceof ImportError) {
        setMessage(error.message)
        setCreating(false)
        return
      }
      if (error instanceof PartialError) {
        // できた場は残る。もう一度押した時に、同じ物が2つできないように、残りだけを、同じつながりに足す形にする
        widthChosen.current = true
        const firstPlace = resumed ?? error.first
        setFirst(firstPlace)
        setGithub(error.rest)
        setMessage(error.message)
        setCreating(false)
        navigate(newPath(error.joinTo), { replace: true, state: { github: error.rest, htmlWidth, first: firstPlace } })
        return
      }
      const reason = error instanceof CreatePlaceError || error instanceof GithubError ? error.reason : ''
      const failed = afterFailed(reason)
      if (!failed.keepFile) {
        setFile(null)
        setGithub([])
      }
      setMessage(failed.message)
      setCreating(false)
    }
  }

  return (
    <main data-screen="new" className={styles.page}>
      <title>新しく始める | くらメモ！</title>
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
            onChange={(event) => chooseFile(event)}
          />
          <button type="button" data-part="choose-html" onClick={() => htmlInput.current?.click()} disabled={creating}>
            HTML を選ぶ
          </button>
          <input ref={htmlInput} type="file" accept={`${HTML_TYPE},.html,.htm`} hidden data-part="html-file" onChange={(event) => chooseFile(event)} />
          <button type="button" data-part="choose-kotlin" onClick={() => kotlinInput.current?.click()} disabled={creating}>
            Kotlin を選ぶ
          </button>
          <input
            ref={kotlinInput}
            type="file"
            accept=".zip,.kt,application/zip,application/x-zip-compressed"
            hidden
            data-part="kotlin-file"
            onChange={(event) => chooseFile(event, refuseKotlinReason, 'kotlin')}
          />
          <button type="button" data-part="choose-processing" onClick={() => processingInput.current?.click()} disabled={creating}>
            Processing を選ぶ
          </button>
          <input
            ref={processingInput}
            type="file"
            accept=".pde,.zip,application/zip,application/x-zip-compressed"
            hidden
            data-part="processing-file"
            onChange={(event) => chooseFile(event, refuseProcessingReason, 'processing')}
          />
          <Link to={from ? `/github?from=${from}` : '/github'} className={styles.linkButton} data-part="choose-github">
            GitHub から取り込む
          </Link>
        </section>

        <dl className={styles.chosen}>
          <dt>選んだ物の名前</dt>
          <dd data-part="chosen-name">
            {github.length > 1 ? (
              <ul className={styles.names}>
                {github.map((source) => (
                  <li key={source.path}>{sourceName(source)}</li>
                ))}
              </ul>
            ) : github.length === 1 ? (
              sourceName(github[0])
            ) : (
              file?.name
            )}
          </dd>
        </dl>

        <p className={styles.note} data-part="html-note">
          ほかのファイルを読む HTML は、崩れて出ることがあります
        </p>

        <fieldset className={styles.group} data-part="html-width" disabled={kotlin || creating}>
          <legend>HTML の幅</legend>
          <label>
            <input type="radio" name="html-width" value="phone" checked={kotlin || htmlWidth === 'phone'} onChange={chooseWidth} onClick={markWidthChosen} />
            スマホの幅
          </label>
          <label>
            <input type="radio" name="html-width" value="pc" checked={!kotlin && htmlWidth === 'pc'} onChange={chooseWidth} onClick={markWidthChosen} />
            PC の幅
          </label>
        </fieldset>

        {/* 「＋」から来た時は、出さない（元の場の知らせ先を使う。決まり「Discord への知らせ」） */}
        {!from && (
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
        )}

        <p className={styles.building} role="status" data-part="building">
          {building}
        </p>

        {/* 失敗の文（alert）と「場を作っています…」（status）は、別の要素。同じ 1 行の枠に出すので、出ても、ほかの物が動かない */}
        <div className={styles.messageRow}>
          <p className={styles.message} role="alert" data-part="message">
            {message}
          </p>
          <p className={styles.note} role="status" data-part="creating-note">
            {creating && !message && !building ? CREATING_NOTE : ''}
          </p>
        </div>

        <section className={styles.actions} aria-label="進む・戻る">
          <Link to={backPath(from)} className={`${styles.linkButton} ${styles.back}`} data-part="back">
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
