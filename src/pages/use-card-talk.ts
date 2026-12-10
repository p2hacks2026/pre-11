import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { type Notice, addBang, placeAnswer } from '../api/places.ts'
import { readName } from '../name.ts'
import { beforeBang, beforeReply, remember, talkMessages } from './card-talk.ts'

// カードの「たしかに」「へんしん」「ひろげる」の様子。カードごとに持つ（気づきの番号で分ける）。

const without = (set: ReadonlySet<number>, number: number) => new Set([...set].filter((one) => one !== number))
const toggled = (set: ReadonlySet<number>, number: number) => (set.has(number) ? without(set, number) : new Set(set).add(number))

export function useCardTalk(placeId: string | undefined, placePath: string) {
  const navigate = useNavigate()
  // この画面で足した「たしかに」と返信（mergeTalk で、読んだ気づきに重ねる）
  const [updates, setUpdates] = useState<ReadonlyMap<number, Notice>>(new Map())
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  const [replying, setReplying] = useState<ReadonlySet<number>>(new Set())
  const [drafts, setDrafts] = useState<ReadonlyMap<number, string>>(new Map())
  const [messages, setMessages] = useState<ReadonlyMap<number, string>>(new Map())
  const [sendingReply, setSendingReply] = useState<ReadonlySet<number>>(new Set())
  // 続けて押しても、2回送らないように（描き直しを待たずに分かる印）
  const sending = useRef(new Set<string>())

  const say = (number: number, message: string) => setMessages((now) => new Map(now).set(number, message))
  const failed = (number: number, error: unknown, message: string) =>
    say(number, error instanceof Error && error.message === 'solved' ? talkMessages.solved : message)
  // 名前を入れたら、この場に戻る
  const askName = (to: string) => navigate(to, { state: { from: placePath } })

  async function bang(notice: Notice) {
    const key = `bang:${notice.number}`
    const step = beforeBang({ notice, name: readName(), sending: sending.current.has(key) })
    if (!placeId || step.do === 'none') return
    if (step.do === 'go') return askName(step.to)
    if (step.do === 'show') return say(notice.number, step.message)
    sending.current.add(key)
    say(notice.number, '')
    try {
      const { again, ...updated } = await addBang(placeId, notice.number, step.name)
      setUpdates((now) => remember(now, updated))
      // 同じ名前で、別の所から先に押していた時
      if (again) say(notice.number, talkMessages.bangAgain)
    } catch (error) {
      failed(notice.number, error, talkMessages.bangFailed)
    } finally {
      sending.current.delete(key)
    }
  }

  async function reply(notice: Notice) {
    const key = `reply:${notice.number}`
    const step = beforeReply({ word: drafts.get(notice.number) ?? '', name: readName(), sending: sending.current.has(key) })
    if (!placeId || step.do === 'none') return
    if (step.do === 'go') return askName(step.to)
    if (step.do === 'show') return say(notice.number, step.message)
    sending.current.add(key)
    say(notice.number, '')
    setSendingReply((now) => new Set(now).add(notice.number))
    try {
      const updated = await placeAnswer(placeId, notice.number, step.answer, step.name)
      setUpdates((now) => remember(now, updated))
      setDrafts((now) => new Map(now).set(notice.number, ''))
      setReplying((now) => without(now, notice.number))
    } catch (error) {
      // 置けなかった時は、一言を残して、もう一度押せるようにする
      failed(notice.number, error, talkMessages.replyFailed)
    } finally {
      sending.current.delete(key)
      setSendingReply((now) => without(now, notice.number))
    }
  }

  return {
    updates,
    say,
    bang,
    reply,
    isExpanded: (number: number) => expanded.has(number),
    toggleExpanded: (number: number) => setExpanded((now) => toggled(now, number)),
    isReplying: (number: number) => replying.has(number),
    toggleReplying: (number: number) => {
      say(number, '')
      setReplying((now) => toggled(now, number))
    },
    draft: (number: number) => drafts.get(number) ?? '',
    write: (number: number, word: string) => setDrafts((now) => new Map(now).set(number, word)),
    message: (number: number) => messages.get(number) ?? '',
    isSending: (number: number) => sendingReply.has(number),
  }
}

export type CardTalk = ReturnType<typeof useCardTalk>
