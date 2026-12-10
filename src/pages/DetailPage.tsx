import { Link, useParams } from 'react-router'
import type { Place } from '../api/places.ts'
import { wordMaxLength } from '../word.ts'
import styles from './detail-page.module.css'
import { DrawnLine } from './ReviewPage.tsx'
import { usePlace } from './use-place.ts'

// 画面「気づきの詳細」。仕様書の表の「見える物」の置き場所を、仮の並びで置く。
// 置いた気づきの、版の画面と線、番号、一言は、決まり「気づきの置き方」で出す。
// 動き（「!」を足す、答えを描いて置く、明かりを点ける・消す、2つの版の画面を並べる）は、決まりごとの Issue で付ける。
// 下の名前、答え、数は、置き場所が見えるようにするための見本。本物は、それぞれの決まりの Issue で出す。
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
// 見本の答え（線と一言と、置いた人の名前）
const sampleAnswers = [{ answerId: 1, word: '（答えの一言）', author: '（答えた人の名前）' }]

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
        {versions.map((version) => (
          <figure key={version.number} className={styles.version} data-part="version">
            <figcaption>{`版 ${version.number}`}</figcaption>
            <div
              className={version.fileUrl ? `${styles.screen} ${styles.hasImage}` : styles.screen}
              data-part="version-screen"
              role="group"
              aria-label={`版 ${version.number} の画面`}
            >
              {version.fileUrl && (
                <img className={styles.image} src={version.fileUrl} alt={`版 ${version.number} の画面（${version.fileName}）`} data-part="version-image" draggable={false} />
              )}
              <svg className={styles.lines} data-part="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="気づきの線">
                {version.lines ? (
                  version.lines.map((line, index) => <DrawnLine key={index} line={line} />)
                ) : (
                  <ellipse cx="40" cy="35" rx="14" ry="10" fill="none" stroke="#e53935" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                )}
              </svg>
            </div>
          </figure>
        ))}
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
            <dd data-part="bang-count">{sampleNotice.bangs}</dd>
          </div>
        </dl>
        <div className={styles.buttons}>
          <button type="button" data-part="add-bang">
            「!」を足す
          </button>
          {/* 点ける・消すは、明かりの今の見た目で、どちらか1つだけ出す */}
          {sampleNotice.lit ? (
            <button type="button" data-part="light-off">
              明かりを消す
            </button>
          ) : (
            <button type="button" data-part="light-on">
              明かりを点ける
            </button>
          )}
        </div>
      </section>

      <section className={styles.answers} aria-label="この気づきに付いた答え">
        <h2>答え</h2>
        <ol className={styles.answerList} data-part="answers">
          {sampleAnswers.map((answer) => (
            <li key={answer.answerId} data-part="answer">
              <p className={styles.word}>{answer.word}</p>
              <span className={styles.author}>{answer.author}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.actions} aria-label="答えを置く">
        <button type="button" data-part="draw-answer">
          答えを描く
        </button>
        <label className={styles.field}>
          一言
          <input type="text" name="word" data-part="word" maxLength={wordMaxLength} />
        </label>
        <button type="button" data-part="place-answer">
          答えとして置く
        </button>
      </section>
    </main>
  )
}
