import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { HistoryRow } from '../../shared/history.ts'
import { type Place, fetchHistory, fetchPlace } from '../api/places.ts'
import HistorySolved from './HistorySolved.tsx'
import styles from './history-page.module.css'
import { historyWhat, historyWhen } from './history-rows.ts'

// 画面「変更の履歴」。最初は解決済みの気づき。通常の履歴に切り替えると、場でやった事が新しい順に並ぶ。
// 場が無い時と、読めなかった時は、一覧の置き場所が見えるように、見本の行を出す。

// 見本の行（新しい順）
const sampleRows: HistoryRow[] = [
  { id: 3, kind: 'solved', noticeNumber: 1, versionNumber: null, createdAt: '2026-12-09T06:20:00.000Z', createdBy: '（名前）' },
  { id: 2, kind: 'notice_placed', noticeNumber: 1, versionNumber: null, createdAt: '2026-12-09T06:10:00.000Z', createdBy: '（名前）' },
  { id: 1, kind: 'place_created', noticeNumber: null, versionNumber: 1, createdAt: '2026-12-09T06:00:00.000Z', createdBy: '（名前）' },
]

// 変更の履歴を読む所（HistoryPage）と、読んだ結果を描く所（HistoryView）を分ける（ReviewPage と同じ形）
export default function HistoryPage() {
  const { placeId } = useParams()
  const [loaded, setLoaded] = useState<{ placeId: string; place: Place | null; rows: HistoryRow[] | null } | null>(null)
  useEffect(() => {
    let current = true
    if (placeId) {
      // 片方が読めない時も、もう片方は使えるようにする。
      Promise.all([fetchPlace(placeId).catch(() => null), fetchHistory(placeId).catch(() => null)]).then(([place, rows]) => {
        if (current) setLoaded({ placeId, place, rows })
      })
    }
    return () => {
      current = false
    }
  }, [placeId])
  const data = loaded?.placeId === placeId ? loaded : null
  const loading = typeof window !== 'undefined' && Boolean(placeId) && loaded?.placeId !== placeId
  return <HistoryView key={placeId} placeId={placeId ?? ''} place={data?.place} rows={data?.rows ?? null} loading={loading} />
}

type HistoryViewProps = {
  placeId: string
  place?: Place | null
  /** 新しい順の行。場が無い時と、読めなかった時は null */
  rows: HistoryRow[] | null
  loading: boolean
}

export function HistoryView({ placeId, place, rows, loading }: HistoryViewProps) {
  const [showRows, setShowRows] = useState(false)
  // 場の番号は、URL に入れられる形に直してから使う（# や / が入っていても、行き先が壊れないように）
  const placePath = `/review/${encodeURIComponent(placeId)}`
  // 読んでいる間は、何も出さない（見本が一瞬だけ見えるのを避ける）
  const shown = loading ? [] : (rows ?? sampleRows)

  return (
    <main data-screen="history" className={styles.page}>
      <title>変更の履歴 | くらメモ！</title>

      <header className={styles.header}>
        <h1 className={styles.heading}>変更の履歴</h1>
        <Link to={placePath} className={styles.linkButton} data-part="close">
          閉じる
        </Link>
      </header>

      <div className={styles.switcher} role="group" aria-label="履歴の表示">
        <button type="button" aria-pressed={!showRows} onClick={() => setShowRows(false)}>解決済み</button>
        <button type="button" aria-pressed={showRows} onClick={() => setShowRows(true)}>通常の履歴</button>
      </div>

      {!showRows && !loading && (place
        ? <HistorySolved place={place} placePath={placePath} rows={rows ?? []} />
        : <p role="status">場を読み込めませんでした</p>)}
      {loading && <p role="status">読み込み中…</p>}

      <section hidden={!showRows} aria-label="通常の履歴">
        {!loading && !rows && <p role="status">履歴を読み込めなかったため、見本を表示しています</p>}
        {/* いつ、誰が、何をしたかの一覧。新しい行が上 */}
        <ol className={styles.rows} data-part="rows" aria-label="いつ、誰が、何をしたかの一覧（新しい順）">
          {shown.map((row) => (
            <li key={row.id} className={styles.row} data-part="row">
              <time className={styles.when} dateTime={row.createdAt} data-part="row-when">
                {historyWhen(row.createdAt)}
              </time>
              <span className={styles.who} data-part="row-who">
                {row.createdBy}
              </span>
              <span className={styles.what} data-part="row-what">
                {historyWhat(row)}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
