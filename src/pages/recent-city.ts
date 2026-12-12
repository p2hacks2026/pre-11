import type { PlaceCounts } from '../api/places.ts'
import type { RecentPlace } from '../recent-places.ts'
import { type BuildingShape, buildingShape } from './night-city.ts'

// 決まり「前に入った場」の、夜のビル群の計算。覚えた場1つが窓1つ。新しい物が先（左上から）。
// 画面に出す見た目（RecentPlaces.tsx、recent-places.module.css）と分けてある。

/** 窓の状態。lit: 灯った明かりが1つ以上ある場、dark: 灯った明かりが0（数を読めていない間も）、gone: 場が無くなった */
export type WindowState = 'lit' | 'dark' | 'gone'

/** 数を読めた（counts が null でない）のに載っていない場は、もう無い */
export function windowState(counts: Map<string, PlaceCounts> | null, placeId: string): WindowState {
  if (counts === null) return 'dark'
  const found = counts.get(placeId)
  if (!found) return 'gone'
  return found.lit >= 1 ? 'lit' : 'dark'
}

/** 場の名前。今までの一覧の行と同じ（GitHub から取り込んだ場は、リポジトリの名前が先） */
export function placeName({ fileName, repo }: Pick<RecentPlace, 'fileName' | 'repo'>): string {
  return repo ? `${repo} ${fileName}` : fileName
}

export const goneText = 'この場は、開けません'

/** 窓を読み上げる道具に伝える言葉。場の名前と、2つの数 */
export function windowLabel(place: RecentPlace, counts: Map<string, PlaceCounts> | null): string {
  const found = counts?.get(place.placeId)
  if (counts !== null && !found) return goneText
  const name = placeName(place)
  return found ? `${name}。解決していない気づき ${found.open}、灯った明かり ${found.lit}` : name
}

/** ビルの並び。ビル1つが持てる窓の数と列の数（順に繰り返す） */
const CAPACITIES = [
  { cols: 3, windows: 6 },
  { cols: 2, windows: 4 },
  { cols: 3, windows: 6 },
  { cols: 2, windows: 4 },
]

export type RecentBuilding = { shape: BuildingShape; cols: number; places: RecentPlace[] }

/** 覚えた場を、新しい順のまま、左のビルから詰める。屋上の形と壁の濃淡と高さは、夜の街と同じ（buildingShape） */
export function recentBuildings(places: RecentPlace[]): RecentBuilding[] {
  const buildings: RecentBuilding[] = []
  for (let start = 0; start < places.length; ) {
    const index = buildings.length
    const cap = CAPACITIES[index % CAPACITIES.length]
    const here = places.slice(start, start + cap.windows)
    buildings.push({ shape: buildingShape(index), cols: Math.min(cap.cols, here.length), places: here })
    start += cap.windows
  }
  return buildings
}

/**
 * 札を、画面の横にはみ出さないように寄せる量（px）。left と right は、寄せる前の札の左右の端、
 * width は画面の幅。札が画面より広い時は、左を合わせる
 */
export function tagShift(left: number, right: number, width: number, margin = 8): number {
  if (right - left > width - margin * 2) return margin - left
  if (left < margin) return margin - left
  if (right > width - margin) return width - margin - right
  return 0
}

/**
 * 札を、窓の下に出すか、上に出すか。下が画面に収まれば下。収まらず、上なら収まる時だけ上。どちらも収まらない時は下
 * （下なら、画面を送れば、全部見える）。top と bottom は窓の上下の端、height は札の高さ、view は画面の高さ
 */
export function tagSide(top: number, bottom: number, height: number, view: number, margin = 8): 'below' | 'above' {
  if (bottom + height <= view - margin) return 'below'
  return top - height >= margin ? 'above' : 'below'
}
