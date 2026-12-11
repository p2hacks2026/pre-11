// 決まり「クラメちゃんの提案」。画面（src/）と Worker の両方で使う形。

/** 提案1つ。basis は基にした考え方の名前。noticeNumber は、気づきに触れた提案だけ数 */
export type Suggestion = { title: string; body: string; basis: string; noticeNumber: number | null }

/** POST /api/places/:placeId/suggestions の返事 */
export type SuggestionsData = { suggestions: Suggestion[] }

/** 提案の数の上限 */
export const MAX_SUGGESTIONS = 3
