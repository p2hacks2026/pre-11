import type { AnswerInput, Line } from '../../shared/notices.ts'
import type { Pen } from './review-lines.ts'

// 気づきの詳細で、答えを置く時の判断（決まり「答え」）。
// 判断は、画面の部品（DetailPage.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const answerMessages = {
  // 仕様書に文が無いので、仮の文
  failed: '答えを置けませんでした',
  // 描いている間に、その気づきが新しい版に付いてきた時（レビューの場の、気づきを置く時と同じ文の形）
  stale: '新しい版があります。開き直してから描いてください',
}

/** 答えの線のペン。仕様書の気づきの詳細には、色と太さを選ぶ所が無いので、1つに決める（仮。気づきの線と見分けやすい青） */
export const answerPen: Pen = { color: '#1e88e5', width: 2 }

/** 「答えとして置く」を押した時に、次にする事 */
export type AnswerStep =
  /** 何もしない（気づきが無い時、置いている途中の時、線も一言も無い時） */
  | { do: 'none' }
  /** 名前を入れる画面へ移る（名前を入れていない端末） */
  | { do: 'go'; to: string }
  /** 答えを送る */
  | { do: 'send'; answer: AnswerInput; name: string }

/**
 * 押した時。lines は描いた線（置く前）、word は一言の欄、name は端末が覚えている名前、
 * hasNotice は気づきを読めたか、placing は置いている途中か。
 * 答えは、線か一言のどちらかがあれば置ける。どちらも無い時は、置かれない（名前を入れる画面へも移らない）
 */
export function beforeAnswer(input: { lines: Line[]; word: string; name: string; hasNotice: boolean; placing: boolean }): AnswerStep {
  const { lines, word, name, hasNotice, placing } = input
  if (!hasNotice || placing) return { do: 'none' }
  const trimmed = word.trim()
  if (lines.length === 0 && trimmed === '') return { do: 'none' }
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', answer: { lines, word: trimmed }, name: name.trim() }
}

/** 置いた後の一言の欄。送った時のままなら空にし、送っている間に書き換えていたら、そのまま残す */
export function wordAfterPlaced(current: string, sent: string): string {
  return current.trim() === sent ? '' : current
}
