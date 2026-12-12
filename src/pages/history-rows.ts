// 画面「変更の履歴」の、1行の出し方（決まり「変更の履歴」）。計算だけなので、テストで確かめられる。

import type { HistoryKind, HistoryRow } from '../../shared/history.ts'

const whatOf: Record<HistoryKind, string> = {
  place_created: '場を作った',
  notice_placed: '気づきを置いた',
  answer_placed: '返信を置いた',
  bang_added: '「たしかに」を足した',
  bang_removed: '「たしかに」を取り消した',
  fix_added: '「直す!」を付けた',
  fix_removed: '「直す!」を外した',
  version_added: '直した画面を足した',
  latest_imported: '最新を取り込んだ',
  solved: '解決した',
  memo_drawn: 'ミニメモに描いた',
  work_started: '取り組み始めた',
  work_stopped: '取り組みをやめた',
  notice_withdrawn: '取り下げた',
}

/** 何をしたか。気づきに関わる行には気づきの番号、版に関わる行には版の番号を添える（例: 解決した（気づき 2）） */
export function historyWhat(row: Pick<HistoryRow, 'kind' | 'noticeNumber' | 'versionNumber'>): string {
  const about = [row.noticeNumber !== null ? `気づき ${row.noticeNumber}` : '', row.versionNumber !== null ? `版 ${row.versionNumber}` : '']
    .filter(Boolean)
    .join('、')
  return about ? `${whatOf[row.kind]}（${about}）` : whatOf[row.kind]
}

const japanTime = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** いつ。日本の時刻で出す（2026-12-09T06:20:00.000Z → 12月9日 15:20） */
export function historyWhen(at: string): string {
  const parts = Object.fromEntries(japanTime.formatToParts(new Date(at)).map((part) => [part.type, part.value]))
  return `${parts.month}月${parts.day}日 ${parts.hour}:${parts.minute}`
}
