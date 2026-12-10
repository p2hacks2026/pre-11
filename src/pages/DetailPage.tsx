import { type PointerEvent, useEffect, useRef, useState } from 'react'
import guide from '../../design/guide.png'
import { Link, useNavigate, useParams } from 'react-router'
import { type Answer, type Notice, type Place, addBang, placeAnswer, setLight } from '../api/places.ts'
import { readName } from '../name.ts'
import { wordMaxLength } from '../word.ts'
import { answerMessages, answerPen, beforeAnswer, wordAfterPlaced } from './detail-answer.ts'
import { beforeBang, bangMessages } from './detail-bang.ts'
import { guideShowMs, showsGuide } from './detail-guide.ts'
import { beforeLight, lightMessages } from './detail-light.ts'
import styles from './detail-page.module.css'
import { DrawnLine } from './ReviewPage.tsx'
import { type DrawEvent, type Drawing, canDrawOn, draw, noDrawing, toPoint } from './review-lines.ts'
import { afterPlaced } from './review-notices.ts'
import { usePlace } from './use-place.ts'

// 画面「気づきの詳細」。仕様書の表の「見える物」の置き場所を、仮の並びで置く。
// 置いた気づきの、版の画面と線、番号、一言は、決まり「気づきの置き方」で出す。
// 明かりを点ける・消すは、決まり「明かり」、「!」を足すは、決まり「「!」を足す」、答えを描いて置くは、決まり「答え」で動く。
// ほかの動き（2つの版の画面を並べる）は、決まりごとの Issue で付ける。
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
}
// 見本の答え（線と一言と、置いた人の名前）。場が無い時に出す
const sampleAnswers: Answer[] = [{ number: 1, versionNumber: 0, lines: [], word: '（答えの一言）', createdAt: '', createdBy: '（答えた人の名前）' }]

// 場を読む所（DetailPage）と、読んだ結果を描く所（DetailView）を分ける（ReviewPage と同じ形）
export default function DetailPage() {
  const { placeId, noticeId } = useParams()
  const { place, loading } = usePlace(placeId)
  return <DetailView placeId={placeId} noticeId={noticeId} place={place} loading={loading} />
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
}

/** 場を読んだ結果を受け取って、気づきの詳細を描く */
export function DetailView({ placeId, noticeId, place, loading }: DetailViewProps) {
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId ?? '')}`

  // 置いた気づき。その気づきを置いた版の画面と、その上の線が出る（2つの版を並べるのは、決まり「気づきが付いてくる」）
  const notice = place?.notices.find((one) => String(one.number) === noticeId)
  const noticeVersion = notice && place?.versions.find((version) => version.number === notice.versionNumber)
  const versions = notice
    ? noticeVersion
      ? [{ number: noticeVersion.number, fileUrl: noticeVersion.fileUrl, fileName: noticeVersion.fileName, lines: notice.lines }]
      : []
    : loading || place
      ? []
      : [sampleNotice.oldestVersion, sampleNotice.newestVersion].map((number) => ({ number, fileUrl: '', fileName: '', lines: null }))
  const word = notice ? notice.word : loading || place ? '' : sampleNotice.word

  // 明かり（決まり「明かり」）と「!」（決まり「「!」を足す」）。送れたら、返ってきた気づきで、この画面も変える
  const navigate = useNavigate()
  const [changed, setChanged] = useState<Notice | null>(null)
  const [lightMessage, setLightMessage] = useState('')
  const [bangMessage, setBangMessage] = useState('')
  const sending = useRef(false)
  const current = notice && changed?.number === notice.number ? changed : notice
  const lit = current ? current.lit : sampleNotice.lit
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
      setChanged(await addBang(place.id, notice.number, step.name))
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
  async function toggleLight() {
    const step = beforeLight({ lit, name: readName() ?? '', hasNotice: Boolean(notice && place), sending: sending.current })
    if (step.do === 'none' || !notice || !place) return
    if (step.do === 'go') {
      // 名前を入れたら、この気づきの詳細に戻る
      navigate(step.to, { state: { from: `${placePath}/detail/${notice.number}` } })
      return
    }
    sending.current = true
    setLightMessage('')
    try {
      const after = await setLight(place.id, notice.number, step.lit, step.name)
      setChanged(after)
      // 点いた時だけ、案内役を出す（決まり「案内役」）
      if (showsGuide(lit, after.lit)) showGuide()
    } catch {
      setLightMessage(lightMessages.failed)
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
  // 線を描く版（いまは、気づきを置いた版。新しい版に付いてくるのは、決まり「気づきが付いてくる」）
  const answerVersion = notice ? versions[versions.length - 1] : undefined
  // 版の画像が出るまでは描けない（画像が出る前と後で、画面の形が変わり、線の位置がずれるため）
  const [shownImage, setShownImage] = useState('')
  const canDraw = drawingAnswer && canDrawOn(loading, answerVersion?.fileUrl || undefined, shownImage)
  function send(event: DrawEvent): boolean {
    const next = draw(drawing.current, event)
    if (next === drawing.current) return false
    drawing.current = next
    setShown(next)
    return true
  }
  const pointOf = (event: PointerEvent<HTMLDivElement>) => toPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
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
      setChanged(await placeAnswer(place.id, notice.number, step.answer, step.name))
      // 置いた線は、置く前の線から除く。一言の欄は、送った時のままなら、空にする
      drawing.current = afterPlaced(drawing.current, step.answer.lines)
      setShown(drawing.current)
      setAnswerWord((now) => wordAfterPlaced(now, step.answer.word))
      if (drawing.current.lines.length === 0) setDrawingAnswer(false)
    } catch {
      // 置けなかった時は、線と一言を残して、もう一度押せるようにする
      setAnswerMessage(answerMessages.failed)
    } finally {
      placing.current = false
    }
  }

  return (
    <main data-screen="detail" className={styles.page}>
      <title>気づきの詳細</title>

      <header className={styles.header}>
        <h1 className={styles.noticeNumber} data-part="notice-number">
          {`気づき ${notice ? notice.number : (noticeId ?? '')}`}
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
          return (
            <figure key={version.number} className={styles.version} data-part="version">
              <figcaption>{`版 ${version.number}`}</figcaption>
              <div
                className={classes}
                data-part="version-screen"
                data-answer-screen={answerHere || undefined}
                role="group"
                aria-label={`版 ${version.number} の画面`}
                {...(answerHere && drawingAnswer ? drawHandlers : {})}
              >
                {version.fileUrl && (
                  <img
                    className={styles.image}
                    src={version.fileUrl}
                    alt={`版 ${version.number} の画面（${version.fileName}）`}
                    data-part="version-image"
                    draggable={false}
                    onLoad={answerHere ? () => setShownImage(version.fileUrl) : undefined}
                  />
                )}
                <svg className={styles.lines} data-part="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="気づきの線">
                  {version.lines ? (
                    version.lines.map((line, index) => <DrawnLine key={index} line={line} />)
                  ) : (
                    <ellipse cx="40" cy="35" rx="14" ry="10" fill="none" stroke="#e53935" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  )}
                </svg>
                {answerHere && answerLines.length > 0 && (
                  <svg className={styles.lines} data-part="answer-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="置く前の答えの線">
                    {answerLines.map((line, index) => (
                      <DrawnLine key={index} line={line} />
                    ))}
                  </svg>
                )}
              </div>
            </figure>
          )
        })}
      </section>

      <section className={styles.notice} aria-label="この気づき">
        <p className={styles.word} data-part="notice-word">
          {word}
        </p>
        <dl className={styles.facts}>
          <div>
            <dt>置いた人</dt>
            <dd data-part="notice-author">{sampleNotice.author}</dd>
          </div>
          <div>
            <dt>「!」の数</dt>
            <dd data-part="bang-count">{bangs}</dd>
          </div>
        </dl>
        <div className={styles.buttons}>
          <button type="button" data-part="add-bang" onClick={pressBang}>
            「!」を足す
          </button>
          {/* 点ける・消すは、明かりの今の見た目で、どちらか1つだけ出す。確かめの問いは出さない */}
          {lit ? (
            <button type="button" data-part="light-off" onClick={toggleLight}>
              明かりを消す
            </button>
          ) : (
            <button type="button" data-part="light-on" onClick={toggleLight}>
              明かりを点ける
            </button>
          )}
        </div>
        <p className={styles.message} role="alert" data-part="light-message">
          {lightMessage}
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
            const version = answer.lines.length > 0 ? place?.versions.find((one) => one.number === answer.versionNumber) : undefined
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
    </main>
  )
}
