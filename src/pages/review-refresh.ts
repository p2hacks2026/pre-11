// 決まり「更新」。レビューの場を開いたままにしていると、1分ごとに場を読み直して、
// ほかの人が置いた気づき、答え、「!」、明かりを出す。
// ほかの人が足した新しい版は、すぐには並べずに「新しい版があります」と出し、押した時に並べる（見ている位置を、勝手に変えないため）。

import type { Place } from '../api/places.ts'

/** 読み直す間（ミリ秒） */
export const refreshIntervalMs = 60_000

/** 並べる版を、古い方から count 個にした場。気づきや明かりは、読み直した物のまま */
export function withVersions(place: Place, count: number): Place {
  if (place.versions.length <= count) return place
  return { ...place, versions: place.versions.slice(0, count) }
}

/** まだ並べていない、新しい版があるか */
export function hasNewVersion(place: Place | null, count: number): boolean {
  return place !== null && place.versions.length > count
}
