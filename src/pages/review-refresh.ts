// 決まり「更新」。レビューの場を開いたままにしていると、1分ごとに場を読み直して、
// ほかの人が置いた気づき、返信、「たしかに」を出す。
// ほかの人が解決して版が増えた時は、すぐには差し替えずに「画面が新しくなりました」と出し、押した時に差し替える（見ている画面を、勝手に変えないため）。

import type { Place } from '../api/places.ts'

/** 読み直す間（ミリ秒） */
export const refreshIntervalMs = 60_000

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
