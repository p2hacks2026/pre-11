import { useEffect, useRef } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router'
import { type Place, screenOfVersion } from '../api/places.ts'
import { shownBangs } from './bang-count.ts'
import { BulbMark } from './Bulb.tsx'
import type { DetailContext } from './detail-context.ts'
import styles from './detail-page.module.css'
import { detailMessages, solvedViews } from './detail-solved.ts'
import { MemoPicture } from './MiniMemo.tsx'
import { isSolved } from './review-bulbs.ts'
import Sketch from './Sketch.tsx'
import SolveScreen from './SolveScreen.tsx'

// 画面「気づきの詳細」（決まり「解決した気づきを見る」）。夜の街の灯った窓を押すと、レビューの場の上に重ねて出る。
// 前の画面（その気づきの電球つき）と後の画面を並べ、番号、一言、名前、ミニメモの絵、返信、「たしかに」の数、解決した人を出す。ここでは、何も足せない。
// 「閉じる」、重ねた物の外を押す、Esc で、重ねた物が消え、レビューの場が送った位置のまま出る。

// 場は、後ろのレビューの場が読んだ物を使う（DetailContext）。読んだ結果を描く所（DetailView）は分ける（ReviewPage と同じ形）
export default function DetailPage() {
  const { placeId, noticeId } = useParams()
  const { place, loading } = useOutletContext<DetailContext>()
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

  // 閉じる（レビューの場へ）。後ろの場は、そのまま出る
  const navigate = useNavigate()
  const close = () => navigate(placePath)
  const pressedOutside = useRef(false)
  // 開いた時に、重ねた物へ目印（フォーカス）を移す。Esc で閉じる
  const dialog = useRef<HTMLElement>(null)
  useEffect(() => {
    dialog.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      // ほかの所が受け取った Esc では、閉じない
      if (event.key === 'Escape' && !event.defaultPrevented) navigate(placePath)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [navigate, placePath])

  const found = place?.notices.find((one) => String(one.number) === noticeId)
  const notice = found && isSolved(found) ? found : null
  const views = place && notice ? solvedViews(notice, place) : null

  return (
    // 重ねた物の外（暗くした所）を押すと閉じる。中で押し始めて外で離した時は、閉じない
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
        <title>気づきの詳細 | くらメモ！</title>

        <header className={styles.header}>
          <h1 id="detail-heading" className={styles.noticeNumber} data-part="notice-number">
            {`気づき ${noticeId ?? ''}`}
          </h1>
          <Link to={placePath} className={styles.linkButton} data-part="close">
            閉じる
          </Link>
        </header>

        {!loading && !notice && (
          <p className={styles.message} role="status" data-part="detail-message">
            {found ? detailMessages.open : detailMessages.notFound}
          </p>
        )}

        {notice && views && (
          <>
            <section className={styles.versions} aria-label="直す前と直した後" data-part="versions">
              {views.before && (
                <SolveScreen
                  side="before"
                  caption="前"
                  src={views.before.version.fileUrl}
                  kind={views.before.version.kind === 'html' ? 'html' : 'image'}
                  htmlWidth={views.before.version.htmlWidth}
                  screen={screenOfVersion(views.before.version)}
                  touchable
                >
                  <span className={styles.bulb} style={{ left: `${views.before.point[0]}%`, top: `${views.before.point[1]}%` }} data-part="detail-bulb">
                    <BulbMark lit size={28} />
                  </span>
                </SolveScreen>
              )}
              {views.after && (
                <SolveScreen
                  side="after"
                  caption="後"
                  src={views.after.fileUrl}
                  kind={views.after.kind === 'html' ? 'html' : 'image'}
                  htmlWidth={views.after.htmlWidth}
                  screen={screenOfVersion(views.after)}
                  touchable
                />
              )}
            </section>

            <section className={styles.notice} aria-label="この気づき">
              <p className={styles.word} data-part="notice-word">
                {notice.word}
              </p>
              <dl className={styles.facts}>
                <div>
                  <dt>置いた人</dt>
                  <dd data-part="notice-author">{notice.createdBy}</dd>
                </div>
                <div>
                  <dt>解決した人</dt>
                  <dd data-part="notice-solver">{notice.solvedBy ?? ''}</dd>
                </div>
                <div>
                  <dt>「たしかに」</dt>
                  <dd data-part="bang-count">{shownBangs(notice.bangs)}</dd>
                </div>
              </dl>
              {(notice.sketch ?? []).length > 0 && (
                <div className={styles.sketch}>
                  <MemoPicture lines={notice.sketch ?? []} label={`気づき ${notice.number} のミニメモの絵`} />
                </div>
              )}
            </section>

            {(notice.answers ?? []).length > 0 && (
              <section className={styles.answers} aria-label="返信">
                <h2>返信</h2>
                <ol className={styles.answerList} data-part="answers">
                  {(notice.answers ?? []).map((answer) => (
                    <li key={answer.number} data-part="answer">
                      <span className={styles.author} data-part="answer-author">
                        {answer.createdBy}
                      </span>
                      {answer.word && (
                        <p className={styles.word} data-part="answer-word">
                          {answer.word}
                        </p>
                      )}
                      {/* 7版より前の、線を描いた答え */}
                      {answer.lines.length > 0 && (
                        <div className={styles.sketch}>
                          <Sketch lines={answer.lines} label={`返信 ${answer.number} の線`} />
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}
      </section>
    </div>
  )
}
