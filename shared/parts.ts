import type { Layout, Part } from './layout.ts'

// 気づきに結び付いた部品を、画面（src/）へ返す形（決まり「AI に渡す」）。

/** 部品1つ。位置と大きさは、画面の中身の全体の左上からの、幅と高さの割合（%）。気づきの位置と同じ数え方 */
export type PartRatio = { tag: string; text: string; x: number; y: number; width: number; height: number }

/** GET /api/places/:placeId/parts の返事。versionNumber は、いちばん新しい版。parts は、解決していない気づきごと（番号の順） */
export type PartsData = { versionNumber: number; parts: { number: number; part: PartRatio | null }[] }

/** 割合（%）を、小数第2位までにする */
export const roundRatio = (value: number) => Math.round(value * 100) / 100

/** 部品の地図の px の部品を、割合にする */
export function partRatio({ tag, text, x, y, w, h }: Part, { width, height }: Layout): PartRatio {
  const across = (value: number) => roundRatio((value / width) * 100)
  const down = (value: number) => roundRatio((value / height) * 100)
  return { tag, text, x: across(x), y: down(y), width: across(w), height: down(h) }
}
