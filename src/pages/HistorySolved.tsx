import { shownBangs } from './bang-count.ts'
import { useState } from 'react'
import { Link } from 'react-router'
import { moveLines } from '../../shared/follow.ts'
import type { HistoryRow } from '../../shared/history.ts'
import { type Notice, type Place, appearancesOf, screenOfVersion } from '../api/places.ts'
import { BulbMark } from './Bulb.tsx'
import styles from './history-page.module.css'
import { historyWhen } from './history-rows.ts'
import { bulbPoint, clampPoint, isSolved } from './review-bulbs.ts'
import SolveScreen from './SolveScreen.tsx'

type Side = 'before' | 'after'

// 版も気づきの位置も、受け口から古い順で届く。途中で置いた電球は最初の位置を、
// 解決して新しい版に付いてこなくなった電球は最後の位置を、同じ割合で重ねる。
function position(notice: Notice, side: Side) {
  const appearances = appearancesOf(notice)
  const at = side === 'before' ? appearances[0] : appearances.at(-1)
  const [x, y] = clampPoint(bulbPoint(at ? moveLines(notice.lines, at.move) : notice.lines))
  return { left: `${x}%`, top: `${y}%` }
}

function solvedCards(place: Place, rows: HistoryRow[]) {
  // 同じ版でいくつも解決した時は、通常の履歴と同じく記録の新しい順。旧版の「直す!」も拾う。
  const events = new Map<number, HistoryRow>()
  for (const row of rows) {
    if ((row.kind === 'solved' || row.kind === 'fix_added') && row.noticeNumber !== null && !events.has(row.noticeNumber)) {
      events.set(row.noticeNumber, row)
    }
  }
  return place.notices.filter(isSolved)
    .map((notice) => ({ notice, event: events.get(notice.number) }))
    .sort((a, b) =>
      (b.notice.solvedVersion ?? 0) - (a.notice.solvedVersion ?? 0) ||
      (b.event?.id ?? 0) - (a.event?.id ?? 0) ||
      b.notice.number - a.notice.number,
    )
}

type Props = { place: Place; placePath: string; rows: HistoryRow[] }

export default function HistorySolved({ place, placePath, rows }: Props) {
  const [side, setSide] = useState<Side>('after')
  const version = side === 'before' ? place.versions[0] : place.versions.at(-1)
  const cards = solvedCards(place, rows)
  return (
    <div className={styles.comparison}>
      <section className={styles.preview} aria-label="修正前と修正後の画面">
        <div className={styles.switcher} role="group" aria-label="表示する画面">
          <button type="button" aria-pressed={side === 'before'} onClick={() => setSide('before')}>修正前</button>
          <button type="button" aria-pressed={side === 'after'} onClick={() => setSide('after')}>修正後</button>
        </div>
        {version ? (
          <SolveScreen
            key={version.number}
            side={side}
            caption={`${side === 'before' ? '修正前' : '修正後'}（版 ${version.number}）`}
            src={version.fileUrl}
            kind={version.kind === 'html' ? 'html' : 'image'}
            htmlWidth={version.htmlWidth}
            screen={screenOfVersion(version)}
            touchable
          >
            {cards.map(({ notice }) => (
              <Link
                key={notice.number}
                className={styles.bulb}
                data-part="history-bulb"
                style={position(notice, side)}
                to={`${placePath}/detail/${notice.number}`}
                aria-label={`気づき ${notice.number} の詳細`}
              >
                <BulbMark lit size={28} />
                <span>{notice.number}</span>
              </Link>
            ))}
          </SolveScreen>
        ) : <p role="status">画面がありません</p>}
      </section>

      <section aria-labelledby="solved-heading">
        <h2 className={styles.subheading} id="solved-heading">解決した気づき（{cards.length}件）</h2>
        {cards.length === 0 ? (
          <p role="status">解決した気づきはまだありません</p>
        ) : (
          <ol className={styles.cards} aria-label="解決した順（新しい順）">
            {cards.map(({ notice, event }) => (
              <li key={notice.number} data-part="history-card">
                <article className={styles.card}>
                  <span className={styles.meta}>
                    <span><strong className={styles.number} aria-label={`気づき ${notice.number}`}>{notice.number}</strong> {notice.createdBy}</span>
                    {event && <time className={styles.when} dateTime={event.createdAt}>{historyWhen(event.createdAt)}</time>}
                  </span>
                  <span className={styles.word}>{notice.word || '（一言なし）'}</span>
                  <span className={styles.meta}>
                    <span>{notice.solvedBy || event?.createdBy ? `${notice.solvedBy ?? event?.createdBy}さんが解決` : '解決済み'}</span>
                  </span>
                  {notice.answers.length > 0 && (
                    <details className={styles.answers}>
                      <summary>返信を表示（{notice.answers.length}件）</summary>
                      {notice.answers.map((answer, index) => <p key={index}>{answer.createdBy}　{answer.word}</p>)}
                    </details>
                  )}
                  <Link className={styles.detail} to={`${placePath}/detail/${notice.number}`}>
                    <span>たしかに {shownBangs(notice.bangs)}</span>
                    <span>へんしん {notice.answers.length}</span>
                    <span>詳細を見る ›</span>
                  </Link>
                </article>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
