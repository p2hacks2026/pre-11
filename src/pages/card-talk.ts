import type { Answer, Notice } from '../api/places.ts'
import type { AnswerInput } from '../../shared/notices.ts'

// カードの「たしかに」「返信」（決まり「「たしかに」」「返信」）の、判断と計算。
// 画面の部品（CardTalk.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const talkMessages = {
  // ここから下は、仕様書に文が無いので、仮の文
  bangFailed: '「たしかに」を押せませんでした',
  emptyReply: '返信を書いてください',
  replyFailed: '返信を置けませんでした',
  solved: 'この気づきは、もう解決しています',
}

/** その名前の人が、もう「たしかに」を押したか（同じ名前の人は、同じ人。決まり「名前を入れる」） */
export function hasBanged(notice: Notice, name: string | null): boolean {
  return name !== null && (notice.bangNames ?? []).includes(name)
}

/** いちばん新しい返信の1行目。返信が無い時は null（7版より前の、線だけの返信は、飛ばす） */
export function latestReplyLine(notice: Notice): string | null {
  const last = [...notice.answers].reverse().find((answer) => answer.word.trim() !== '')
  return last ? last.word.trim().split('\n')[0] : null
}

/** 返信が1件でも、名前や2行目以降を読めるようにする。 */
export function openLabel(notice: Notice, expanded: boolean): string | null {
  const count = notice.answers.length
  if (!count && !notice.sketch?.length) return null
  if (expanded) return 'たたむ'
  if (count >= 2) return `ほか ${count - 1} 件の返信を表示`
  if (notice.sketch?.length) return 'ミニメモの絵を表示'
  return '返信を表示'
}

export type TalkStep<T> =
  /** 何もしない（送っている途中の時） */
  | { do: 'none' }
  /** 名前を入れる画面へ移る（名前を入れていない端末） */
  | { do: 'go'; to: string }
  /** 文を出す */
  | { do: 'show'; message: string }
  | ({ do: 'send'; name: string } & T)

/** 押してある名前の時だけ、取り消しを送る。 */
export function beforeBang(input: { notice: Notice; name: string | null; sending: boolean }): TalkStep<{ remove: boolean }> {
  const { notice, name, sending } = input
  if (sending) return { do: 'none' }
  if (!name) return { do: 'go', to: '/name' }
  return { do: 'send', name, remove: hasBanged(notice, name) }
}

/** 「送信」を押した時。一言が空の時は、置かれない（名前を入れる画面へも移らない） */
export function beforeReply(input: { word: string; name: string | null; sending: boolean }): TalkStep<{ answer: AnswerInput }> {
  const { name, sending } = input
  if (sending) return { do: 'none' }
  const word = input.word.trim()
  if (!word) return { do: 'show', message: talkMessages.emptyReply }
  if (!name) return { do: 'go', to: '/name' }
  return { do: 'send', name, answer: { word } }
}

const joinAnswers = (a: Answer[], b: Answer[]) => {
  const numbers = new Set(a.map((one) => one.number))
  return [...a, ...b.filter((added) => !numbers.has(added.number))].sort((x, y) => x.number - y.number)
}

/** ひろげた所に出す、返信の文。7版より前の、線だけの返信は、文が無いので、代わりの語（数と、並びを合わせる） */
export const replyText = (answer: Answer) => (answer.word.trim() === '' ? '（線だけの返信）' : answer.word)

export type TalkUpdate = {
  answers: Answer[]
  posted?: number
  bang?: { at: number; state: Pick<Notice, 'bangNames' | 'bangs' | 'lit'> }
}

/** 返信は増えるだけ。「たしかに」は取り消せるので、操作後に始めた読み直しからは、読んだ結果をそのまま使う。 */
export function mergeTalk(notices: Notice[], updates: ReadonlyMap<number, TalkUpdate>, readAt: number | null): Notice[] {
  if (updates.size === 0) return notices
  return notices.map((notice) => {
    const update = updates.get(notice.number)
    if (!update) return notice
    const { bang, answers } = update
    const state = bang && (readAt === null || readAt <= bang.at) ? bang.state : undefined
    return { ...notice, ...state, answers: joinAnswers(notice.answers, answers) }
  })
}

/** 返信の結果が遅れて届いても、「たしかに」を古い状態に戻さない。 */
export function remember(updates: ReadonlyMap<number, TalkUpdate>, notice: Notice, bangAt?: number): ReadonlyMap<number, TalkUpdate> {
  const last = updates.get(notice.number)
  const { bangNames, bangs, lit } = notice
  const bang = bangAt === undefined ? last?.bang : { at: bangAt, state: { bangNames, bangs, lit } }
  const posted = bangAt === undefined ? notice.answers.at(-1)?.number : last?.posted
  return new Map(updates).set(notice.number, { bang, posted, answers: joinAnswers(last?.answers ?? [], notice.answers) })
}
