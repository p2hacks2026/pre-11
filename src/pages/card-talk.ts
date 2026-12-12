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

/**
 * 返信をひらく時の文（決まり「返信をひらく」）。返信が2つ以上ある時は「ほか N 件の返信を表示」（N は返信の数 − 1）、
 * 返信が1つ以下でミニメモの絵がある時は「ミニメモの絵を表示」。どちらでもない時は null（ボタンを出さない）。
 * ひろげている時は「たたむ」（ひろげる物がある時だけ）
 */
export function openLabel(notice: Notice, expanded: boolean): string | null {
  const more = notice.answers.length >= 2 ? `ほか ${notice.answers.length - 1} 件の返信を表示` : (notice.sketch ?? []).length > 0 ? 'ミニメモの絵を表示' : null
  return more === null ? null : expanded ? 'たたむ' : more
}

export type TalkStep<T> =
  /** 何もしない（送っている途中の時） */
  | { do: 'none' }
  /** 名前を入れる画面へ移る（名前を入れていない端末） */
  | { do: 'go'; to: string }
  /** 文を出す */
  | { do: 'show'; message: string }
  | ({ do: 'send'; name: string } & T)

/** 「たしかに」を押した時。2回目は、送らず、何も出さない（押したボタンが明かりの色のままなので、もう押した事は、色で分かる） */
export function beforeBang(input: { notice: Notice; name: string | null; sending: boolean }): TalkStep<object> {
  const { notice, name, sending } = input
  if (sending) return { do: 'none' }
  if (!name) return { do: 'go', to: '/name' }
  if (hasBanged(notice, name)) return { do: 'none' }
  return { do: 'send', name }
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

/**
 * 読んだ気づきに、この画面で足した「たしかに」と返信を重ねる。
 * どちらも増えるだけなので、両方にある物を合わせる（15秒ごとの読み直しが、古くても新しくても、減らない）。ほかの事は、読んだ物のまま
 */
export function mergeTalk(notices: Notice[], updates: ReadonlyMap<number, Notice>): Notice[] {
  if (updates.size === 0) return notices
  return notices.map((notice) => {
    const update = updates.get(notice.number)
    if (!update) return notice
    const bangNames = [...new Set([...(notice.bangNames ?? []), ...(update.bangNames ?? [])])]
    return { ...notice, bangNames, bangs: Math.max(notice.bangs, update.bangs, 1 + bangNames.length), answers: joinAnswers(notice.answers, update.answers) }
  })
}

/** 返ってきた気づきを、覚える。返事が追い越して届いても、減らないように、前に覚えた物と合わせる */
export function remember(updates: ReadonlyMap<number, Notice>, notice: Notice): ReadonlyMap<number, Notice> {
  return new Map(updates).set(notice.number, mergeTalk([notice], updates)[0])
}
