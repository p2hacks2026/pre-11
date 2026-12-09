import { type PointerEvent, memo, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { type Place, fetchPlace } from '../api/places.ts'
import markOff from '../../design/mark-off.png'
import markOn from '../../design/mark-on.png'
import { type Line, addPoint, isLine, pointsAttr, toPoint } from './review-lines.ts'
import styles from './review-page.module.css'

// 画面「レビューの場」。仕様書の表の「見える物」の置き場所を、仮の並びで置く。
// 動き（線を描く、気づきを置く、版を足す、数を数える、など）は、決まりごとの Issue で付ける。
// 下の数と印と線は、置き場所が見えるようにするための見本。本物は、それぞれの決まりの Issue で出す。

// ペンの色は6つ、太さは3つ（色と名前は仮）
const penColors = [
  { name: '赤', color: '#e53935' },
  { name: 'だいだい', color: '#fb8c00' },
  { name: '黄', color: '#fdd835' },
  { name: '緑', color: '#43a047' },
  { name: '青', color: '#1e88e5' },
  { name: '黒', color: '#212121' },
]
const penWidths = [
  { name: '細い', width: 2 },
  { name: 'ふつう', width: 5 },
  { name: '太い', width: 10 },
]

// 見本の印（消えた見た目と、点いた見た目を1つずつ）。x と y は、版の画面の左上からの割合（%）
const sampleMarks = [
  { noticeId: 1, lit: false, bangs: 1, x: 34, y: 30 },
  { noticeId: 2, lit: true, bangs: 1, x: 70, y: 62 },
]

// 線1本。描き終えた線は変わらないので、なぞっている間に、作り直さない
const DrawnLine = memo(function DrawnLine({ line }: { line: Line }) {
  return (
    <polyline
      data-part="line"
      points={pointsAttr(line.points)}
      fill="none"
      stroke={line.color}
      strokeWidth={line.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
    />
  )
})

export default function ReviewPage() {
  const { placeId } = useParams()
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId ?? '')}`
  const origin = typeof window === 'undefined' ? '' : window.location.origin

  // 場を読む（決まり「場の作り方」）。場の URL を開けば、どの端末でも、置いてある版が出る
  const [loaded, setLoaded] = useState<{ placeId: string; place: Place | null } | null>(null)
  useEffect(() => {
    let current = true
    if (placeId) {
      fetchPlace(placeId)
        .then((found) => {
          if (current) setLoaded({ placeId, place: found })
        })
        .catch(() => {
          // 読めなかった時は、場が無い時と同じ出し方
          if (current) setLoaded({ placeId, place: null })
        })
    }
    return () => {
      current = false
    }
  }, [placeId])
  // この Issue では、1つ目の版だけを出す（版が2つ以上の時の並びは、決まり「直した画面」）
  // 別の場へ移った直後は、前の場の版を出さない
  const place = loaded && loaded.placeId === placeId ? loaded.place : null
  const firstVersion = place?.versions[0]
  // 見本（数と印と線）は、本物の場には出さない。読んでいる間も出さない（一瞬だけ見えるのを避ける）
  const loading = typeof window !== 'undefined' && Boolean(placeId) && loaded?.placeId !== placeId
  const marks = loading || place ? [] : sampleMarks
  const litCount = marks.filter((mark) => mark.lit).length

  // 線を描く（決まり「線の描き方」）。
  // drawn は、置く前の線。場ごとに持つ（別の場へ移ったら、前の場の線は出さない）。
  // 置く前の線は、この端末の中だけにある（ほかの端末には、出ない）。
  const [drawn, setDrawn] = useState<{ placeId: string | undefined; lines: Line[] }>({ placeId, lines: [] })
  const lines = drawn.placeId === placeId ? drawn.lines : []
  // 今なぞっている途中の線。1本ずつ描く（2本目の指は、線にしない）
  const drawing = useRef<{ pointerId: number; captured: boolean; line: Line } | null>(null)
  const [current, setCurrent] = useState<Line | null>(null)
  // 色と太さは、最初に選ばれている物。選べるようにするのは、決まり「ペン」
  const pen = { color: penColors[0].color, width: penWidths[0].width }

  // 版の画像が出るまでは、描けない（画像が出る前と後で、画面の形が変わり、線の位置がずれるため）
  const [shownImage, setShownImage] = useState('')
  const canDraw = !loading && (!firstVersion || shownImage === firstVersion.fileUrl)

  function startLine(event: PointerEvent<HTMLDivElement>) {
    if (!canDraw || drawing.current || event.button !== 0) return
    // 印を押した時は、線を描かない（気づきの詳細へ進む）
    if (event.target instanceof Element && event.target.closest('a')) return
    let captured = true
    try {
      // なぞっている間に、画面の外へ出ても、続きを受け取る
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // 受け取れない時は、画面の外へ出た所で、線を終える（leaveScreen）
      captured = false
    }
    const point = toPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
    drawing.current = { pointerId: event.pointerId, captured, line: { ...pen, points: [point] } }
    setCurrent(drawing.current.line)
  }

  function extendLine(event: PointerEvent<HTMLDivElement>) {
    const active = drawing.current
    if (!active || active.pointerId !== event.pointerId) return
    const point = toPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect())
    active.line = addPoint(active.line, point)
    setCurrent(active.line)
  }

  function endLine(event: PointerEvent<HTMLDivElement>, keep: boolean) {
    const active = drawing.current
    if (!active || active.pointerId !== event.pointerId) return
    drawing.current = null
    setCurrent(null)
    // 2本の指で広げ始めた時など、途中でやめた線（keep が false）は、残さない
    if (!keep) return
    // 離した所までを、線にする
    const line = addPoint(active.line, toPoint(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect()))
    if (isLine(line)) {
      setDrawn((before) => ({ placeId, lines: [...(before.placeId === placeId ? before.lines : []), line] }))
    }
  }

  function leaveScreen(event: PointerEvent<HTMLDivElement>) {
    // 続きを受け取れていない時は、画面の外で離しても分からないので、出た所で線を終える
    if (drawing.current && !drawing.current.captured) endLine(event, true)
  }

  return (
    <main data-screen="review" className={styles.page}>
      <title>レビューの場</title>

      <section className={styles.summary} aria-label="この場について">
        <dl className={styles.counts}>
          <div>
            <dt>気づきの数</dt>
            <dd data-part="notice-count">{marks.length}</dd>
          </div>
          <div>
            <dt>明かりが点いた数</dt>
            <dd data-part="lit-count">{litCount}</dd>
          </div>
          <div>
            <dt>付いてこなかった気づきの数</dt>
            <dd data-part="left-behind-count">0</dd>
          </div>
        </dl>
        <dl className={styles.place}>
          <div>
            <dt>場の URL</dt>
            <dd data-part="place-url">{`${origin}${placePath}`}</dd>
          </div>
          <div>
            <dt>場の合言葉</dt>
            <dd data-part="place-password">--------</dd>
          </div>
        </dl>
      </section>

      <button type="button" className={styles.newVersion} data-part="new-version-notice">
        新しい版があります
      </button>

      <section className={styles.tools} aria-label="描く道具">
        <fieldset className={styles.group} data-part="mode">
          <legend>描くと触る</legend>
          <label>
            <input type="radio" name="mode" value="draw" defaultChecked />
            描く
          </label>
          <label>
            <input type="radio" name="mode" value="touch" />
            触る
          </label>
        </fieldset>
        <fieldset className={styles.group} data-part="pen-color">
          <legend>ペンの色</legend>
          {penColors.map(({ name, color }, index) => (
            <label key={color} className={styles.swatch} style={{ backgroundColor: color }}>
              <input type="radio" name="pen-color" value={color} defaultChecked={index === 0} aria-label={name} />
            </label>
          ))}
        </fieldset>
        <fieldset className={styles.group} data-part="pen-width">
          <legend>ペンの太さ</legend>
          {penWidths.map(({ name, width }, index) => (
            <label key={width}>
              <input type="radio" name="pen-width" value={width} defaultChecked={index === 0} />
              {name}
            </label>
          ))}
        </fieldset>
        <button type="button" data-part="undo">
          1つ戻す
        </button>
      </section>

      {/* 版が、古い順に、左から横に並ぶ面。この Issue では、版1つ分の置き場所まで */}
      <section className={styles.board} aria-label="版が並ぶ面" data-part="board">
        <article className={styles.version} data-part="version">
          <h2 className={styles.versionHeading} data-part="version-heading">
            <span>版 1</span>
            <span>{`気づき ${marks.length}`}</span>
            <span>{`明かり ${litCount}`}</span>
          </h2>
          <div
            className={firstVersion ? `${styles.screen} ${styles.hasImage}` : styles.screen}
            data-part="version-screen"
            role="group"
            aria-label="版 1 の画面"
            onPointerDown={startLine}
            onPointerMove={extendLine}
            onPointerUp={(event) => endLine(event, true)}
            onPointerCancel={(event) => endLine(event, false)}
            onPointerLeave={leaveScreen}
          >
            {firstVersion && (
              <img className={styles.image} src={firstVersion.fileUrl} alt={`版 1 の画面（${firstVersion.fileName}）`} data-part="version-image" draggable={false} onLoad={() => setShownImage(firstVersion.fileUrl)} />
            )}
            <svg className={styles.lines} data-part="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="画面の上の線">
              {marks.length > 0 && (
                <ellipse cx="22" cy="30" rx="9" ry="12" fill="none" stroke={penColors[0].color} strokeWidth="1" vectorEffect="non-scaling-stroke" />
              )}
              {lines.map((line, index) => (
                <DrawnLine key={index} line={line} />
              ))}
              {current && <DrawnLine line={current} />}
            </svg>
            {marks.map((mark) => (
              <Link
                key={mark.noticeId}
                to={`${placePath}/detail/${mark.noticeId}`}
                className={styles.mark}
                style={{ left: `${mark.x}%`, top: `${mark.y}%` }}
                data-part="mark"
                data-lit={mark.lit}
                aria-label={`気づき ${mark.noticeId}（${mark.lit ? '明かりが点いている' : '明かりが消えている'}、「!」の数 ${mark.bangs}）`}
              >
                <img src={mark.lit ? markOn : markOff} alt="" />
                <span className={styles.markNumber} data-part="mark-number">
                  {mark.noticeId}
                </span>
                <span className={styles.markBangs} data-part="mark-bangs">
                  !{mark.bangs}
                </span>
              </Link>
            ))}
          </div>
        </article>
      </section>

      <section className={styles.actions} aria-label="気づきを置く">
        <label className={styles.word}>
          一言
          <input type="text" name="word" data-part="word" />
        </label>
        <button type="button" data-part="place-notice">
          気づきとして置く
        </button>
        <button type="button" data-part="add-version">
          直した画面を足す
        </button>
        <Link to={`${placePath}/history`} className={styles.linkButton} data-part="history">
          変更の履歴
        </Link>
      </section>
    </main>
  )
}
