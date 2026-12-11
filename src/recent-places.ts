// 決まり「前に入った場」。端末が、入った事のある場を覚える。
// 覚えるのは、端末（ブラウザの localStorage）の中だけ。サーバーには、誰がどの場に入ったかを残さない。
import type { Place } from './api/places.ts'

export const MAX_RECENT_PLACES = 20
const storageKey = 'pre-11:recent-places'

/** 覚えた場1つ。fileName は1つ目の版のファイルの名前、repo は1つ目の版が GitHub から取り込んだ版の時のリポジトリの名前 */
export type RecentPlace = { placeId: string; fileName: string; repo: string | null }

// localStorage が使えないブラウザ（止められている時や、容量が無い時）では、開いている間だけ覚える
let memory: string | null = null

function readText(): string | null {
  // サーバーの側で描く時（テストなど）は、端末の置き場所が無い
  if (typeof window === 'undefined') return null
  try {
    return memory ?? window.localStorage.getItem(storageKey)
  } catch {
    return memory
  }
}

function write(places: RecentPlace[]): void {
  const text = JSON.stringify(places)
  try {
    window.localStorage.setItem(storageKey, text)
    memory = null
  } catch {
    memory = text
  }
}

const isRecentPlace = (value: unknown): value is RecentPlace => {
  const place = value as Partial<RecentPlace> | null
  return typeof place?.placeId === 'string' && typeof place.fileName === 'string' && (place.repo === null || typeof place.repo === 'string')
}

/** 覚えた場。最後に入った順（新しい物が先） */
export function readRecentPlaces(): RecentPlace[] {
  try {
    const value: unknown = JSON.parse(readText() ?? '[]')
    return Array.isArray(value) ? value.filter(isRecentPlace).slice(0, MAX_RECENT_PLACES) : []
  } catch {
    return []
  }
}

/** 「外す」。端末の一覧から消すだけで、場そのものは消さない。残った一覧を返す */
export function removeRecentPlace(placeId: string): RecentPlace[] {
  const rest = readRecentPlaces().filter((place) => place.placeId !== placeId)
  write(rest)
  return rest
}

// 今いるレビューの場と、そのタブの場。ここに入っている場が出た時は、入ったのではなく、タブを替えた（か、同じ場に戻った）だけ
let around = new Set<string>()

/**
 * レビューの場が出た時に呼ぶ。入った場を、一覧のいちばん上に覚える。
 * タブを替えて出た場と、変更の履歴などから戻って出し直した場は、覚えない。
 */
export function enterPlace(place: Pick<Place, 'id' | 'versions' | 'tabs'>): void {
  const first = place.versions[0]
  if (!first) return
  const stayed = around.has(place.id)
  around = new Set([place.id, ...(place.tabs ?? []).map((tab) => tab.placeId)])
  if (stayed) return
  const entry = { placeId: place.id, fileName: first.fileName, repo: first.github?.repo ?? null }
  write([entry, ...readRecentPlaces().filter((one) => one.placeId !== place.id)].slice(0, MAX_RECENT_PLACES))
}

/** はじめの画面が出た時に呼ぶ。この後に出る場は、タブの場でも、入り直した場として覚える */
export function leaveReview(): void {
  around = new Set()
}
