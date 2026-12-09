import { Link, useParams } from 'react-router'
import { wordMaxLength } from '../word.ts'
import styles from './detail-page.module.css'

// 画面「気づきの詳細」。仕様書の表の「見える物」の置き場所を、仮の並びで置く。
// 動き（「!」を足す、答えを描いて置く、明かりを点ける・消す、2つの版の画面を並べる）は、決まりごとの Issue で付ける。
// 下の版、線、一言、名前、答え、数は、置き場所が見えるようにするための見本。本物は、それぞれの決まりの Issue で出す。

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

export default function DetailPage() {
  const { placeId, noticeId } = useParams()
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId ?? '')}`
  const versions = [sampleNotice.oldestVersion, sampleNotice.newestVersion]

  return (
    <main data-screen="detail" className={styles.page}>
      <title>気づきの詳細</title>

      <header className={styles.header}>
        <h1 className={styles.noticeNumber} data-part="notice-number">
          {`気づき ${noticeId ?? ''}`}
        </h1>
        <Link to={placePath} className={styles.linkButton} data-part="close">
          閉じる
        </Link>
      </header>

      {/* いちばん古い版と、いちばん新しい版の画面が、並んで出る。1つの版にしか出ていない時は、1つ */}
      <section className={styles.versions} aria-label="この気づきが出ている版" data-part="versions">
        {versions.map((version) => (
          <figure key={version} className={styles.version} data-part="version">
            <figcaption>{`版 ${version}`}</figcaption>
            <div className={styles.screen} data-part="version-screen" role="group" aria-label={`版 ${version} の画面`}>
              <svg className={styles.lines} data-part="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="気づきの線">
                <ellipse cx="40" cy="35" rx="14" ry="10" fill="none" stroke="#e53935" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              </svg>
            </div>
          </figure>
        ))}
      </section>

      <section className={styles.notice} aria-label="この気づき">
        <p className={styles.word} data-part="notice-word">
          {sampleNotice.word}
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
