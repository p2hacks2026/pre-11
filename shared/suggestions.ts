// 決まり「くらめちゃんの提案」。画面（src/）と Worker の両方で使う形。

/** 提案1つ。basis は基にした考え方の名前。noticeNumber は、気づきに触れた提案だけ数 */
export type Suggestion = { title: string; body: string; basis: string; noticeNumber: number | null }

/** POST /api/places/:placeId/suggestions の返事 */
export type SuggestionsData = { suggestions: Suggestion[] }

/** 提案の数の上限 */
export const MAX_SUGGESTIONS = 3

// 決まり「くらめちゃんに相談」。カードから、気づき1つの直し方の案を聞く。

/** 直し方の案1つ（題と、2〜3文） */
export type Idea = { title: string; body: string }

/** POST /api/places/:placeId/notices/:number/consult の返事 */
export type ConsultData = { ideas: Idea[] }
