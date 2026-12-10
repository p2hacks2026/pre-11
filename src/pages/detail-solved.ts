import { moveLines } from '../../shared/follow.ts'
import { type Notice, type Place, type Version, appearancesOf } from '../api/places.ts'
import { bulbPoint, clampPoint } from './review-bulbs.ts'

// 解決した気づきを見る（決まり「解決した気づきを見る」）の計算。どの版を「前」と「後」にするか。

export const detailMessages = {
  // 仕様書に無い時の文（行き先を直に開いた時だけ出る）
  notFound: 'この気づきは見つかりません',
  open: 'この気づきは、まだ解決していません',
}

export type SolvedViews = {
  /** その気づきが最後に出ていた版と、その上の電球の所（%） */
  before: { version: Version; point: [number, number] } | null
  /** 解決した時にできた版 */
  after: Version | null
}

/**
 * 解決した気づきの、前の画面と後の画面。
 * 7版より前に「直す!」を付けた気づきは、解決した版が分からないので、最後に出ていた版の次の版を「後」にする（無ければ、出さない）
 */
export function solvedViews(notice: Notice, place: Place): SolvedViews {
  const appearances = appearancesOf(notice).filter((one) => !notice.solvedVersion || one.versionNumber < notice.solvedVersion)
  const last = appearances.reduce<(typeof appearances)[number] | null>((found, one) => (!found || one.versionNumber > found.versionNumber ? one : found), null)
  const version = last ? place.versions.find((one) => one.number === last.versionNumber) : undefined
  let before: SolvedViews['before'] = null
  if (last && version) {
    // 電球の所は、レビューの場と同じ決め方
    before = { version, point: clampPoint(bulbPoint(moveLines(notice.lines, last.move))) }
  }
  const afterNumber = notice.solvedVersion ?? (version ? version.number + 1 : null)
  return { before, after: place.versions.find((one) => one.number === afterNumber) ?? null }
}
