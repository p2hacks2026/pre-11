import type { PlaceCounts } from '../api/places.ts'
import type { RecentPlace } from '../recent-places.ts'

// 決まり「前に入った場」の、はじめの画面の夜の街（ビル1つ ＝ 覚えた場1つ）の計算。
// 画面に出す見た目（RecentPlaces.tsx、recent-places.module.css）と分けてある。

/** 数の読み込みの様子。読んでいる間（loading）、通信の失敗で読めなかった時（failed）、読めた時（loaded） */
export type CountsState = { state: 'loading' } | { state: 'failed' } | { state: 'loaded'; byId: Map<string, PlaceCounts> }

/** 1つの場の数の見え方。loaded で載っていない場は、無いと分かった（gone） */
export type PlaceInfo = 'loading' | 'failed' | 'gone' | { open: number; lit: number }

export function placeInfo(counts: CountsState, placeId: string): PlaceInfo {
  if (counts.state !== 'loaded') return counts.state
  const found = counts.byId.get(placeId)
  return found ? { open: found.open, lit: found.lit } : 'gone'
}

/** 場の名前。タブと同じ（GitHub から取り込んだ場は、リポジトリの名前が先） */
export function placeName({ fileName, repo }: Pick<RecentPlace, 'fileName' | 'repo'>): string {
  return repo ? `${repo} ${fileName}` : fileName
}

export const goneText = 'この場は、開けません'
export const failedText = '数を、読めませんでした'
export const emptyText = '気づきは、まだ無い'

/** ビルを読み上げる道具に伝える言葉。場の名前と、2つの数（箱が替わった時の知らせも同じ言葉） */
export function placeLabel(place: RecentPlace, info: PlaceInfo): string {
  const name = placeName(place)
  if (info === 'gone') return `${name}。${goneText}`
  if (info === 'loading') return name
  if (info === 'failed') return `${name}。${failedText}`
  return `${name}。未解決の気づき ${info.open}、解決した気づき ${info.lit}`
}

/** ビルを押した時の、選ぶ場。同じビルをもう一度押すと、選びを外す（押した印 aria-pressed に合わせる） */
export function toggleSelected(selected: string | null, placeId: string): string | null {
  return selected === placeId ? null : placeId
}

/** 「外す」の後に、選びを移す先。外したビルの隣（右、無ければ左）。ビルが無くなれば null */
export function neighborAfterRemove(places: RecentPlace[], placeId: string): string | null {
  const at = places.findIndex((place) => place.placeId === placeId)
  if (at < 0) return null
  return (places[at + 1] ?? places[at - 1])?.placeId ?? null
}

// ---- ビルの形 ----

export type Cols = 2 | 3 | 4

/** 場の番号から決まる数（開き直しても同じ） */
function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619) >>> 0
  }
  return value
}

/** 窓の列の数（2・3・4）と、窓の無い所の高さのばらつき（px）。場ごとに決まる */
export function buildingLook(placeId: string): { cols: Cols; rise: number } {
  const value = hash(placeId)
  return { cols: (2 + (value % 3)) as Cols, rise: 24 + ((value >>> 8) % 90) }
}

/** ビルの幅（画面の幅の約 10%・12.5%・15%。どのビルも 96px より細くしない）。CSS の幅と同じ式 */
const WIDTH_PERCENT: Record<Cols, number> = { 2: 10, 3: 12.5, 4: 15 }
export const MIN_BUILDING_WIDTH = 96
export function buildingWidth(cols: Cols, viewWidth: number): number {
  return Math.max(MIN_BUILDING_WIDTH, (WIDTH_PERCENT[cols] * viewWidth) / 100)
}

// CSS（recent-places.module.css）と同じ寸法
const BORDER = 2
const PAD_X = 12
export const WINDOW_GAP = 8
const WINDOW_MAX = 40
/** 窓の上（上の余白、名前の2行、名前の下の余白、枠線）と、窓の下の余白 */
const HEAD = 58
const FOOT = 12
/** 「＋12」の行 */
const MORE_ROW = 22
/** どの列のビルでも全部出る窓の数 */
export const ALWAYS_FITS = 12
/** ビルの高さの上限（画面の高さの割合） */
export const MAX_HEIGHT_RATE = 0.7

export function windowSize(cols: Cols, viewWidth: number): number {
  const inner = buildingWidth(cols, viewWidth) - BORDER * 2 - PAD_X * 2 - WINDOW_GAP * (cols - 1)
  return Math.min(WINDOW_MAX, Math.floor(inner / cols))
}

export type BuildingPlan = {
  /** 出す窓。灯った窓が先 */
  lit: number
  dark: number
  /** 出せなかった窓の数（灯った窓と灯らない窓の合計）。0 なら「＋◯」は出さない */
  more: number
  /** 窓の無い所の高さ（px）。高さのばらつき（気づきが少ない場も、上限を超えない形に縮める） */
  rise: number
}

/**
 * ビルの窓の数（決まり「前に入った場」）。高さは画面の高さの約7割まで。
 * 12 個までなら、どの列でも全部出す。入りきらない時は、灯った窓と灯らない窓の割合を元に近くし、
 * 解決していない気づきが1つでもあれば灯らない窓を1つ以上、解決した気づきが1つでもあれば灯った窓を1つ以上出す
 */
export function planBuilding(info: { open: number; lit: number }, look: { cols: Cols; rise: number }, view: { width: number; height: number }): BuildingPlan {
  const { open, lit } = info
  const total = open + lit
  const { cols } = look
  const cell = windowSize(cols, view.width) + WINDOW_GAP
  const maxHeight = view.height * MAX_HEIGHT_RATE
  const base = HEAD + FOOT
  const sure = Math.ceil(Math.min(total, ALWAYS_FITS) / cols)
  // 12 個を超える場は、「＋◯」の行が出る事があるので、その分も残す
  const reserve = total > ALWAYS_FITS ? MORE_ROW : 0
  const rise = Math.max(0, Math.min(look.rise, maxHeight - base - sure * cell - reserve))
  const free = maxHeight - base - rise
  const rowsAll = Math.ceil(total / cols)
  const rowsFit = Math.max(sure, Math.floor((free + WINDOW_GAP) / cell))
  if (rowsAll <= rowsFit) return { lit, dark: open, more: 0, rise }
  // 入りきらない。「＋◯」の行の分を空けて、窓の行を決める
  const rows = Math.max(2, sure, Math.floor((free - MORE_ROW + WINDOW_GAP) / cell))
  const shown = Math.min(total - 1, rows * cols)
  let litShown = Math.round((shown * lit) / total)
  if (lit > 0) litShown = Math.max(litShown, 1)
  if (open > 0) litShown = Math.min(litShown, shown - 1)
  litShown = Math.max(0, Math.min(litShown, lit))
  const darkShown = Math.min(shown - litShown, open)
  return { lit: litShown, dark: darkShown, more: total - litShown - darkShown, rise }
}
