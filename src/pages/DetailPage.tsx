import { type PointerEvent, useEffect, useRef, useState } from 'react'
import guide from '../../design/guide.png'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router'
import { HTML_SIZES, type HtmlWidth } from '../../shared/files.ts'
import { composeMoves, invertMove, moveLines } from '../../shared/follow.ts'
import { type Answer, type Appearance, type Notice, type Place, addBang, appearancesOf, placeAnswer, setFixed } from '../api/places.ts'
import { readName } from '../name.ts'
import { wordMaxLength } from '../word.ts'
import { answerMessages, answerPen, beforeAnswer, wordAfterPlaced } from './detail-answer.ts'
import { beforeBang, bangMessages } from './detail-bang.ts'
import type { DetailContext } from './detail-context.ts'
import { guideShowMs, showsGuide } from './detail-guide.ts'
import { beforeFix, fixMessages } from './detail-fix.ts'
import styles from './detail-page.module.css'
import { DrawnLine } from './ReviewPage.tsx'
import { type DrawEvent, type Drawing, type Line, canDrawOn, draw, noDrawing, toPoint } from './review-lines.ts'
import { afterPlaced } from './review-notices.ts'
import Sketch from './Sketch.tsx'
import VersionHtml from './VersionHtml.tsx'

// 画面「気づきの詳細」。レビューの場の上に重ねて出す（行き先は、今までどおり /review/:placeId/detail/:noticeId）。
// 並びは、レビューの場（#58 で絵に合わせた物）と揃える。「閉じる」、重ねた物の外を押す、Esc で、重ねた物が消え、レビューの場が送った位置のまま出る。
// 置いた気づきの、版の画面と線、番号、一言は、決まり「気づきの置き方」で出す。
// 明かりは「!」の数で決まり（決まり「明かり」）、「直す!」を付ける・外すは、決まり「「直す!」」、「!」を足すは、決まり「「!」を足す」、答えを描いて置くは、決まり「答え」で動く。
// 気づきが出ている、いちばん古い版と、いちばん新しい版の画面を並べ、どちらにも線を出すのは、決まり「気づきが付いてくる」。
// 下の名前は、置き場所が見えるようにするための見本。本物は、それぞれの決まりの Issue で出す。
// 場が無い時は、版、線、一言も、見本を出す。

// 見本の気づき。この気づきが出ている、いちばん古い版と、いちばん新しい版
const sampleNotice = {
  oldestVersion: 1,
  newestVersion: 2,
  word: '（気づきの一言）',
  author: '（置いた人の名前）',
  bangs: 1,
  lit: false,
  fixed: false,
}
// 見本の答え（線と一言と、置いた人の名前）。場が無い時に出す
const sampleAnswers: Answer[] = [{ number: 1, versionNumber: 0, lines: [], word: '（答えの一言）', createdAt: '', createdBy: '（答えた人の名前）' }]

/** 詳細に出す版の画面1つ。lines は、その版の上の気づきの線（見本の時は null）。move は、置いた版 → この版の、線の動かし方 */
type ShownVersion = {
  number: number
  fileUrl: string
  fileName: string
  /** HTML の版の時は、その出る幅。画像の版では undefined */
  htmlWidth: HtmlWidth | undefined
  lines: Line[] | null
  move: Appearance['move'] | null
}

/** 気づきが出ている、いちばん古い版と、いちばん新しい版（1つの版にしか出ていない時は、1つ）。場に無い版は、出さない */
function shownVersions(notice: Notice, place: Place | null): ShownVersion[] {
  const appearances = appearancesOf(notice)
  const ends = appearances.length > 1 ? [appearances[0], appearances[appearances.length - 1]] : appearances
  return ends.flatMap((appearance) => {
    const version = place?.versions.find((one) => one.number === appearance.versionNumber)
    if (!version) return []
    return [
      {
        number: version.number,
        fileUrl: version.fileUrl,
        fileName: version.fileName,
        htmlWidth: version.kind === 'html' ? (version.htmlWidth ?? 'phone') : undefined,
        lines: moveLines(notice.lines, appearance.move),
        move: appearance.move,
      },
    ]
  })
}

// 場は、後ろのレビューの場が読んだ物を使う（DetailContext）。読んだ結果を描く所（DetailView）は分ける（ReviewPage と同じ形）
export default function DetailPage() {
  const { placeId, noticeId } = useParams()
  const { place, loading, onChanged } = useOutletContext<DetailContext>()
  // 別の気づきを開いたら、描きかけの答えなどは持ち越さない
  return <DetailView key={noticeId} placeId={placeId} noticeId={noticeId} place={place} loading={loading} onChanged={onChanged} />
}

type DetailViewProps = {
  /** 場の番号（URL の :placeId） */
  placeId: string | undefined
  /** 気づきの番号（URL の :noticeId） */
  noticeId: string | undefined
  /** 読んだ場。無い場と、読めなかった場と、読んでいる間は null */
  place: Place | null
  /** 場を読んでいる間は true */
  loading: boolean
  /** 明かり・「!」・答えで気づきが変わった時。後ろのレビューの場にも伝える */
  onChanged?: (notice: Notice) => void
}

/** 場を読んだ結果を受け取って、気づきの詳細を描く */
export function DetailView({ placeId, noticeId, place, loading, onChanged }: DetailViewProps) {
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId ?? '')}`

  // 閉じる（レビューの場へ）。後ろの場は、そのまま出る
  const navigate = useNavigate()
  const close = () => navigate(placePath)
  const pressedOutside = useRef(false)
  // 開いた時に、重ねた物へ目印（フォーカス）を移す。Esc で閉じる
  const dialog = useRef<HTMLElement>(null)
  useEffect(() => {
    dialog.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      // 日本語の変換中の Esc（変換の取り消し）と、ほかの所が受け取った Esc では、閉じない
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) navigate(placePath)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navigate, placePath])

  // 置いた気づき。その気づきが出ている、いちばん古い版（置いた版）と、いちばん新しい版の画面が、並んで出る。
  // 1つの版にしか出ていない時は、1つ。どちらの画面にも、その版の上の所に、気づきの線が出る（決まり「気づきが付いてくる」）
  const notice = place?.notices.find((one) => String(one.number) === noticeId)
  const versions: ShownVersion[] = notice
    ? shownVersions(notice, place)
    : loading || place
      ? []
      : [sampleNotice.oldestVersion, sampleNotice.newestVersion].map((number) => ({ number, fileUrl: '', fileName: '', htmlWidth: undefined, lines: null, move: null }))
  const word = notice ? notice.word : loading || place ? '' : sampleNotice.word
  // 置いた人は、その人が入れた名前（決まり「名前の出方」。GitHub の名前は出ない）
  const author = notice ? notice.createdBy : loading || place ? '' : sampleNotice.author

  // 「!」（決まり「「!」を足す」）と「直す!」（決まり「「直す!」」）。送れたら、返ってきた気づきで、この画面も変える。
  // 明かりは、「!」の数が 2 以上で点く（決まり「明かり」。手で点けたり消したりするボタンは無い）
  const [changed, setChangedHere] = useState<Notice | null>(null)
  // 変わった気づきは、この画面と、後ろのレビューの場の両方に出す
  function setChanged(notice: Notice) {
    setChangedHere(notice)
    onChanged?.(notice)
  }
  const [fixMessage, setFixMessage] = useState('')
  const [bangMessage, setBangMessage] = useState('')
  const sending = useRef(false)
  const current = notice && changed?.number === notice.number ? changed : notice
  const lit = current ? current.lit : sampleNotice.lit
  const fixed = current ? current.fixed === true : sampleNotice.fixed
  const bangs = current ? current.bangs : sampleNotice.bangs
  const answers = current ? current.answers : loading || place ? [] : sampleAnswers
  async function pressBang() {
    const step = beforeBang({ name: readName() ?? '', hasNotice: Boolean(notice && place), sending: sending.current })
    if (step.do === 'none' || !notice || !place) return
    if (step.do === 'go') {
      // 名前を入れたら、この気づきの詳細に戻る
      navigate(step.to, { state: { from: `${placePath}/detail/${notice.number}` } })
      return
    }
    sending.current = true
    setBangMessage('')
    try {
      const after = await addBang(place.id, notice.number, step.name)
      setChanged(after)
      // 足して明かりが点いた時だけ、足した人の画面に、案内役を出す（決まり「案内役」）
      if (showsGuide(lit, after.lit)) showGuide()
    } catch {
      setBangMessage(bangMessages.failed)
    } finally {
      sending.current = false
    }
  }
  // 案内役（決まり「案内役」）。点いた時に出し、3秒で消す。続けて点けた時は、そこから3秒
  const [guideShown, setGuideShown] = useState(false)
  const guideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  function showGuide() {
    setGuideShown(true)
    clearTimeout(guideTimer.current)
    guideTimer.current = setTimeout(() => setGuideShown(false), guideShowMs)
  }
  // 画面を離れる時は、消す時計を止める
  useEffect(() => () => clearTimeout(guideTimer.current), [])
  async function toggleFix() {
    const step = beforeFix({ fixed, name: readName() ?? '', hasNotice: Boolean(notice && place), sending: sending.current })
    if (step.do === 'none' || !notice || !place) return
    if (step.do === 'go') {
      // 名前を入れたら、この気づきの詳細に戻る
      navigate(step.to, { state: { from: `${placePath}/detail/${notice.number}` } })
      return
    }
    sending.current = true
    setFixMessage('')
    try {
      setChanged(await setFixed(place.id, notice.number, step.fixed, step.name))
    } catch {
      setFixMessage(fixMessages.failed)
    } finally {
      sending.current = false
    }
  }

  // 答え（決まり「答え」）。「答えを描く」を押すと、その気づきが出ている、いちばん新しい版の画面の上に、線を描ける
  const [drawingAnswer, setDrawingAnswer] = useState(false)
  const drawing = useRef<Drawing>(noDrawing)
  const [shown, setShown] = useState<Drawing>(noDrawing)
  const [answerWord, setAnswerWord] = useState('')
  const [answerMessage, setAnswerMessage] = useState('')
  const placing = useRef(false)
  // 線を描く版（その気づきが出ている、いちばん新しい版）
  const answerVersion = notice ? versions[versions.length - 1] : undefined
  // 版の画面が出るまでは描けない（出る前と後で、画面の形が変わり、線の位置がずれるため）
  const [shownImage, setShownImage] = useState('')
  const canDraw = drawingAnswer && canDrawOn(loading, answerVersion?.fileUrl || undefined, shownImage)
  // HTML の版は、答えを描かない間は、中を送って見られる。描き始める時は、HTML を最初の状態に戻す（読み直す）。
  // 線は、最初の状態の画面の上にだけ描く（決まり「描くと触る」と同じ）
  const [resetKey, setResetKey] = useState(0)
  // HTML の版の、中身の高さいっぱいの層。答えの線の位置は、この層の中の割合で決める（画像の版では、画面そのもの）
  const layer = useRef<HTMLDivElement>(null)
  // 答えの線（決まり「答え」）。答えを描いた版の上の線を、いちばん新しい版の上の所に動かして出す（答えの線も、一緒に付いてくる）
  const answerLinesOnNewest: Line[] =
    answerVersion?.move && current
      ? current.answers.flatMap((answer) => {
          const drawnOn = appearancesOf(current).find((one) => one.versionNumber === answer.versionNumber)
          return drawnOn && answerVersion.move ? moveLines(answer.lines, composeMoves(invertMove(drawnOn.move), answerVersion.move)) : []
        })
      : []
  function send(event: DrawEvent): boolean {
    const next = draw(drawing.current, event)
    if (next === drawing.current) return false
    drawing.current = next
    setShown(next)
    return true
  }
  const pointOf = (event: PointerEvent<HTMLDivElement>) => toPoint(event.clientX, event.clientY, (layer.current ?? event.currentTarget).getBoundingClientRect())
  function startLine(event: PointerEvent<HTMLDivElement>) {
    const started = send({ type: 'down', pointerId: event.pointerId, point: pointOf(event), pen: answerPen, canDraw, mainButton: event.button === 0, onMark: false })
    if (!started) return
    try {
      // なぞっている間に、画面の外へ出ても、続きを受け取る
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      send({ type: 'captureFailed', pointerId: event.pointerId })
    }
  }
  const drawHandlers = {
    onPointerDown: startLine,
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => send({ type: 'move', pointerId: event.pointerId, point: pointOf(event) }),
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => send({ type: 'up', pointerId: event.pointerId, point: pointOf(event) }),
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => send({ type: 'cancel', pointerId: event.pointerId }),
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => send({ type: 'leave', pointerId: event.pointerId, point: pointOf(event) }),
  }
  const answerLines = [...shown.lines, ...(shown.stroke ? [shown.stroke.line] : [])]
  // 「答えを描く」を押す。なぞっている途中で押した時は、その線を残さない（画面から指を離した事が、届かなくなるため）
  function toggleDrawing() {
    if (drawing.current.stroke) {
      drawing.current = { ...drawing.current, stroke: null }
      setShown(drawing.current)
    }
    if (!drawingAnswer && answerVersion?.htmlWidth) {
      // HTML は、最初の状態に戻し終わるまで描けない
      setResetKey((key) => key + 1)
      setShownImage('')
    }
    setDrawingAnswer((now) => !now)
  }

  async function putAnswer() {
    const step = beforeAnswer({ lines: drawing.current.lines, word: answerWord, name: readName() ?? '', hasNotice: Boolean(notice && place), placing: placing.current })
    if (step.do === 'none' || !notice || !place) return
    if (step.do === 'go') {
      // 名前を入れたら、この気づきの詳細に戻る
      navigate(step.to, { state: { from: `${placePath}/detail/${notice.number}` } })
      return
    }
    placing.current = true
    setAnswerMessage('')
    try {
      setChanged(await placeAnswer(place.id, notice.number, step.answer, step.name, answerVersion?.number))
      // 置いた線は、置く前の線から除く。一言の欄は、送った時のままなら、空にする
      drawing.current = afterPlaced(drawing.current, step.answer.lines)
      setShown(drawing.current)
      setAnswerWord((now) => wordAfterPlaced(now, step.answer.word))
      if (drawing.current.lines.length === 0) setDrawingAnswer(false)
    } catch (error) {
      // 置けなかった時は、線と一言を残して、もう一度押せるようにする。
      // 描いている間に新しい版ができていた時は、押し直しても置けないので、開き直すように言う
      setAnswerMessage(error instanceof Error && error.message === 'stale_version' ? answerMessages.stale : answerMessages.failed)
    } finally {
      placing.current = false
    }
  }

  return (
    // 重ねた物の外（暗くした所）を押すと閉じる。中で押し始めて外で離した時（線を描いている時など）は、閉じない
    <div
      className={styles.backdrop}
      data-part="detail-backdrop"
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (pressedOutside.current && event.target === event.currentTarget) close()
        pressedOutside.current = false
      }}
    >
      <section ref={dialog} data-screen="detail" className={styles.page} role="dialog" aria-modal="true" aria-labelledby="detail-heading" tabIndex={-1}>
        <title>気づきの詳細</title>

        <header className={styles.header}>
          <h1 id="detail-heading" className={styles.noticeNumber} data-part="notice-number">
            {`気づき ${notice ? notice.number : (noticeId ?? '')}`}
            {/* 「直す!」が付いている時は、番号の横に札が出る（決まり「「直す!」」） */}
            {fixed && (
              <span className={styles.fixTag} data-part="fix-tag">
                直す!
              </span>
            )}
          </h1>
          <Link to={placePath} className={styles.linkButton} data-part="close">
            閉じる
          </Link>
        </header>

        {/* いちばん古い版と、いちばん新しい版の画面が、並んで出る。1つの版にしか出ていない時は、1つ */}
        <section className={styles.versions} aria-label="この気づきが出ている版" data-part="versions">
          {versions.map((version) => {
            // 答えを描くのは、その気づきが出ている、いちばん新しい版の画面だけ
            const answerHere = version === answerVersion
            const classes = [styles.screen, version.fileUrl ? styles.hasImage : '', answerHere && drawingAnswer ? styles.drawing : ''].filter(Boolean).join(' ')
            // 画面の上の線。気づきの線（その版の上の所）。いちばん新しい版には、置いた答えの線と、置く前の答えの線も
            const overlay = (
              <>
                <svg className={styles.lines} data-part="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="気づきの線">
                  {version.lines ? (
                    version.lines.map((line, index) => <DrawnLine key={index} line={line} />)
                  ) : (
                    <ellipse cx="40" cy="35" rx="14" ry="10" fill="none" stroke="#e53935" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  )}
                </svg>
                {answerHere && answerLinesOnNewest.length > 0 && (
                  <svg className={styles.lines} data-part="placed-answer-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="答えの線">
                    {answerLinesOnNewest.map((line, index) => (
                      <DrawnLine key={index} line={line} />
                    ))}
                  </svg>
                )}
                {answerHere && answerLines.length > 0 && (
                  <svg className={styles.lines} data-part="answer-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="置く前の答えの線">
                    {answerLines.map((line, index) => (
                      <DrawnLine key={index} line={line} />
                    ))}
                  </svg>
                )}
              </>
            )
            return (
              <figure key={version.number} className={styles.version} data-part="version">
                <figcaption>{`版 ${version.number}`}</figcaption>
                <div
                  className={classes}
                  data-part="version-screen"
                  data-answer-screen={answerHere || undefined}
                  role="group"
                  aria-label={`版 ${version.number} の画面`}
                  // HTML は、選んだ幅より大きくはしない（レビューの場と同じ）
                  style={version.htmlWidth ? { maxWidth: HTML_SIZES[version.htmlWidth].width } : undefined}
                  {...(answerHere && drawingAnswer ? drawHandlers : {})}
                >
                  {/* HTML の版は、HTML のまま出す（決まり「HTML の置き方」）。線は、中身と一緒に動く層に置く */}
                  {version.fileUrl && version.htmlWidth && (
                    <VersionHtml
                      src={version.fileUrl}
                      width={version.htmlWidth}
                      title={`版 ${version.number} の画面（${version.fileName}）`}
                      touchable={!(answerHere && drawingAnswer)}
                      resetKey={answerHere ? resetKey : 0}
                      onLoad={() => {
                        if (answerHere) setShownImage(version.fileUrl)
                      }}
                      layerRef={answerHere ? layer : undefined}
                    >
                      {overlay}
                    </VersionHtml>
                  )}
                  {version.fileUrl && !version.htmlWidth && (
                    <img
                      className={styles.image}
                      src={version.fileUrl}
                      alt={`版 ${version.number} の画面（${version.fileName}）`}
                      data-part="version-image"
                      draggable={false}
                      onLoad={answerHere ? () => setShownImage(version.fileUrl) : undefined}
                    />
                  )}
                  {!version.htmlWidth && overlay}
                </div>
              </figure>
            )
          })}
        </section>

        <section className={styles.notice} aria-label="この気づき">
          {/* ミニスペースの絵（決まり「ミニスペース」）。置いた後は、足すことも変えることもできない */}
          {notice && (
            <div className={styles.sketch}>
              <Sketch lines={notice.sketch ?? []} label={`気づき ${notice.number} のミニスペースの絵`} />
            </div>
          )}
          <p className={styles.word} data-part="notice-word">
            {word}
          </p>
          <dl className={styles.facts}>
            <div>
              <dt>置いた人</dt>
              <dd data-part="notice-author">{author}</dd>
            </div>
            <div>
              <dt>「!」の数</dt>
              <dd data-part="bang-count">{bangs}</dd>
            </div>
            {/* 明かりは、「!」の数で決まる。見るだけで、押して変える所は無い */}
            <div>
              <dt>明かり</dt>
              <dd data-part="light-state" data-lit={lit}>
                {lit ? '点いている' : '消えている'}
              </dd>
            </div>
          </dl>
          <div className={styles.buttons}>
            <button type="button" data-part="add-bang" onClick={pressBang}>
              「!」を足す
            </button>
            {/* 付ける・外すは、今「直す!」が付いているかで、どちらか1つだけ出す。確かめの問いは出さない */}
            {fixed ? (
              <button type="button" data-part="fix-off" onClick={toggleFix}>
                「直す!」を外す
              </button>
            ) : (
              <button type="button" data-part="fix-on" onClick={toggleFix}>
                直す!
              </button>
            )}
          </div>
          <p className={styles.message} role="alert" data-part="fix-message">
            {fixMessage}
          </p>
          <p className={styles.message} role="alert" data-part="bang-message">
            {bangMessage}
          </p>
        </section>

        <section className={styles.answers} aria-label="この気づきに付いた答え">
          <h2>答え</h2>
          <ol className={styles.answerList} data-part="answers">
            {answers.map((answer) => {
              // 線がある答えは、線を描いた版の画面を小さく出し、その上に線を出す
              const found = answer.lines.length > 0 ? place?.versions.find((one) => one.number === answer.versionNumber) : undefined
              // HTML の版は、小さな画面には出さない（線だけを出す）
              const version = found?.kind === 'html' ? undefined : found
              return (
                <li key={answer.number} data-part="answer">
                  {answer.lines.length > 0 && (
                    <div
                      className={version?.fileUrl ? `${styles.screen} ${styles.hasImage} ${styles.answerScreen}` : `${styles.screen} ${styles.answerScreen}`}
                      data-part="answer-screen"
                      role="img"
                      aria-label={`答え ${answer.number} の線`}
                    >
                      {version?.fileUrl && <img className={styles.image} src={version.fileUrl} alt="" draggable={false} />}
                      <svg className={styles.lines} data-part="answer-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
                        {answer.lines.map((line, index) => (
                          <DrawnLine key={index} line={line} />
                        ))}
                      </svg>
                    </div>
                  )}
                  {answer.word && (
                    <p className={styles.word} data-part="answer-word">
                      {answer.word}
                    </p>
                  )}
                  <span className={styles.author} data-part="answer-author">
                    {answer.createdBy}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>

        <section className={styles.actions} aria-label="答えを置く">
          {/* 押すと、画面の上に線を描ける。もう一度押すと、描くのをやめる（描いた線は残る） */}
          <button type="button" data-part="draw-answer" aria-pressed={drawingAnswer} onClick={toggleDrawing}>
            答えを描く
          </button>
          <label className={styles.field}>
            一言
            <input type="text" name="word" data-part="word" maxLength={wordMaxLength} value={answerWord} onChange={(event) => setAnswerWord(event.target.value)} />
          </label>
          <button type="button" data-part="place-answer" onClick={putAnswer}>
            答えとして置く
          </button>
          <p className={styles.message} role="alert" data-part="answer-message">
            {answerMessage}
          </p>
        </section>

        {/* 明かりが点いた時の案内役。画面の右下の端に出て、3秒で消える */}
        {guideShown && (
          <figure className={styles.guide} data-part="light-guide" role="status" aria-label="明かりが点きました">
            <img src={guide} alt="案内役のキャラクター" width={96} height={96} />
          </figure>
        )}
      </section>
    </div>
  )
}
