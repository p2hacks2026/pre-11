import type { Place } from '../api/places.ts'

/**
 * レビューの場が、上に重ねた気づきの詳細へ渡す物。
 * 詳細は、後ろの場が読んだ場を使う（詳細を開いても閉じても、場を読み直さない）。詳細では、何も足せない
 */
export type DetailContext = {
  /** 後ろの場が読んだ場（この画面で置いた気づきも入っている）。読んでいる間と、無い場は null */
  place: Place | null
  /** 場を読んでいる間は true */
  loading: boolean
}
