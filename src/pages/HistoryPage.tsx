import { Link, useParams } from 'react-router'
import styles from './history-page.module.css'

// 画面「変更の履歴」。仕様書の表の「見える物」（いつ、誰が、何をしたかの一覧（新しい順）、「閉じる」ボタン）を、仮の並びで置く。
// 行を残す動きは、決まり「変更の履歴」の Issue で付ける。
// 下の行は、一覧の置き場所が見えるようにするための見本。本物は、決まり「変更の履歴」の Issue で出す。

// 見本の行（新しい順）。at は、いつ（日本の時刻）
const sampleRows = [
  { rowId: 3, at: '2026-12-09T15:20', who: '（名前）', what: '明かりを点けた（気づき 1）' },
  { rowId: 2, at: '2026-12-09T15:10', who: '（名前）', what: '気づきを置いた（気づき 1）' },
  { rowId: 1, at: '2026-12-09T15:00', who: '（名前）', what: '場を作った（版 1）' },
]

// 2026-12-09T15:20 → 12月9日 15:20
const toLabel = (at: string) => {
  const [date, time] = at.split('T')
  const [, month, day] = date.split('-')
  return `${Number(month)}月${Number(day)}日 ${time}`
}

export default function HistoryPage() {
  const { placeId } = useParams()
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId ?? '')}`

  return (
    <main data-screen="history" className={styles.page}>
      <title>変更の履歴</title>

      <header className={styles.header}>
        <h1 className={styles.heading}>変更の履歴</h1>
        <Link to={placePath} className={styles.linkButton} data-part="close">
          閉じる
        </Link>
      </header>

      {/* いつ、誰が、何をしたかの一覧。新しい行が上 */}
      <ol className={styles.rows} data-part="rows" aria-label="いつ、誰が、何をしたかの一覧（新しい順）">
        {sampleRows.map((row) => (
          <li key={row.rowId} className={styles.row} data-part="row">
            <time className={styles.when} dateTime={row.at} data-part="row-when">
              {toLabel(row.at)}
            </time>
            <span className={styles.who} data-part="row-who">
              {row.who}
            </span>
            <span className={styles.what} data-part="row-what">
              {row.what}
            </span>
          </li>
        ))}
      </ol>
    </main>
  )
}
