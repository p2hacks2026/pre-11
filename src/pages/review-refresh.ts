// 決まり「更新」。レビューの場を開いたままにしていると、15秒ごとに場を読み直して、
// ほかの人が置いた気づき、返信、「たしかに」を出す。画面に出ていない間は読まず、戻った時にすぐ1回読む。
// ほかの人が解決して版が増えた時は、すぐには差し替えずに「画面が新しくなりました」と出し、押した時に差し替える（見ている画面を、勝手に変えないため）。

import type { Place } from '../api/places.ts'

/** 読み直す間（ミリ秒） */
export const refreshIntervalMs = 15_000

/** 読み直しの始め方に要る、document の部分（テストで差し替えられるように） */
export type VisibilityDocument = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

/**
 * 読み直しを始める。画面に出ている間だけ、refreshIntervalMs ごとに poll を呼ぶ。
 * 画面が隠れた（別のタブを見ている、ウィンドウをしまっている）間は呼ばず、戻った時に、すぐ1回呼んで、そこからまた refreshIntervalMs ごとに呼ぶ。
 * 返す関数で止める。
 */
export function startRefreshing(poll: () => void, doc: VisibilityDocument, interval: number = refreshIntervalMs): () => void {
  let timer: ReturnType<typeof setInterval> | undefined
  const stopTimer = () => {
    if (timer !== undefined) clearInterval(timer)
    timer = undefined
  }
  const startTimer = () => {
    timer = setInterval(() => {
      if (doc.visibilityState !== 'hidden') poll()
    }, interval)
  }
  const changed = () => {
    if (doc.visibilityState === 'hidden') {
      stopTimer()
      return
    }
    // 出ている間に、もう動いている時（隠れずに通知だけ来た時）は、何もしない
    if (timer !== undefined) return
    poll()
    startTimer()
  }
  if (doc.visibilityState !== 'hidden') startTimer()
  doc.addEventListener('visibilitychange', changed)
  return () => {
    stopTimer()
    doc.removeEventListener('visibilitychange', changed)
  }
}

/**
 * 並べる版を、古い方から count 個にした場。気づきは、読み直した物を出す。ただし、まだ出していない版に関わる事は、出さない:
 * その版で解決した気づきは、まだ解決していない形のまま（電球とカードが残り、夜の街の窓は灯らない）。その版に置いた気づきは出さない。
 * 「画面が新しくなりました」を押すと、まとめて変わる（決まり「更新」）
 */
export function withVersions(place: Place, count: number): Place {
  if (place.versions.length <= count) return place
  const versions = place.versions.slice(0, count)
  const shown = versions.at(-1)?.number ?? 0
  const notices = place.notices
    .filter((notice) => notice.versionNumber <= shown)
    .map((notice) => ((notice.solvedVersion ?? 0) > shown ? { ...notice, fixed: false, solvedVersion: null, solvedBy: null } : notice))
  return { ...place, versions, notices }
}

/** まだ並べていない、新しい版があるか */
export function hasNewVersion(place: Place | null, count: number): boolean {
  return place !== null && place.versions.length > count
}
