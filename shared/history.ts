// 変更の履歴の行の形（決まり「変更の履歴」）。画面と Worker の両方で使う。

/** 何をしたか。solved は「解決した」（気づきごとに1行）。fix_added と fix_removed は、6版の「直す!」を付けた・外した */
export const historyKinds = ['place_created', 'notice_placed', 'answer_placed', 'bang_added', 'bang_removed', 'fix_added', 'fix_removed', 'version_added', 'latest_imported', 'solved', 'memo_drawn', 'work_started', 'work_stopped', 'notice_withdrawn'] as const
export type HistoryKind = (typeof historyKinds)[number]

/** 変更の履歴の1行 */
export type HistoryRow = {
  id: number
  kind: HistoryKind
  /** 気づきに関わる行の、気づきの番号（関わらない時は null） */
  noticeNumber: number | null
  /** 版に関わる行の、版の番号（関わらない時は null） */
  versionNumber: number | null
  createdAt: string
  createdBy: string
}
