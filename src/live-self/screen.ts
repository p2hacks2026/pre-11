// この道具自身を HTML 1枚にして動かす時（src/live-self/start.ts）の、移った先の画面のタブ（決まり「移った先の画面」）の扱い。
// 移った先のタブは、同じ HTML を、枠の名前「pre-11:screen:/path」で新しく開く。枠の中の覚え書きは空なので、
// そのままだと、名前の無い端末として、名前を入れる画面へ移ってしまう。そこで、そのタブだけ、見本の名前を入れた形で始める。
import { matchPath } from 'react-router'
import { FRAME_SCREEN_NAME } from '../../shared/frame.ts'

/** 移った先のタブに入れる、見本の名前（見本のデータの、気づきを置いた人と同じ） */
export const SAMPLE_NAME = '見本さん'

/** App.tsx の行き先（8つの画面）。画面を足したり、行き先を変えたりした時は、ここも合わせる（screen.test.ts が App.tsx と突き合わせる） */
export const SCREEN_PATTERNS = ['/', '/name', '/new', '/github', '/help', '/review/:placeId', '/review/:placeId/detail/:noticeId', '/review/:placeId/history']

/** 枠の名前から、移った先の画面の path を取り出す（frameShim と同じ読み方）。移った先のタブでない時は null */
export function screenOfFrameName(frameName: string): string | null {
  if (!frameName.startsWith(FRAME_SCREEN_NAME)) return null
  const path = frameName.slice(FRAME_SCREEN_NAME.length).split('\n')[0]
  return path.startsWith('/') ? path : null
}

/** App.tsx にある行き先か */
export function isKnownScreen(path: string): boolean {
  return SCREEN_PATTERNS.some((pattern) => matchPath({ path: pattern, end: true }, path) !== null)
}
