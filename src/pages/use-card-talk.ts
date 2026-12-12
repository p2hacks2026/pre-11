import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { type Notice, addBang, placeAnswer, removeBang } from '../api/places.ts'
import { readName } from '../name.ts'
import { playSound } from '../sound.ts'
import { type TalkUpdate, beforeBang, beforeReply, remember, talkMessages } from './card-talk.ts'

// カードの「たしかに」「返信」「ほか N 件の返信を表示」の様子。カードごとに持つ（気づきの番号で分ける）。

const without = (set: ReadonlySet<number>, number: number) => new Set([...set].filter((one) => one !== number))
const toggled = (set: ReadonlySet<number>, number: number) => (set.has(number) ? without(set, number) : new Set(set).add(number))

export function useCardTalk(placeId: string | undefined, placePath: string) {
  const navigate = useNavigate()
  // この画面で変更した「たしかに」と返信（mergeTalk で、読んだ気づきに重ねる）
  const [updates, setUpdates] = useState<ReadonlyMap<number, TalkUpdate>>(new Map())
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  const [replying, setReplying] = useState<ReadonlySet<number>>(new Set())
  // 取り下げの確かめを出しているカード（決まり「取り下げる」）
  const [withdrawing, setWithdrawing] = useState<ReadonlySet<number>>(new Set())
  const [drafts, setDrafts] = useState<ReadonlyMap<number, string>>(new Map())
  const [messages, setMessages] = useState<ReadonlyMap<number, string>>(new Map())
  const [sendingReply, setSendingReply] = useState<ReadonlySet<number>>(new Set())
  // 続けて押しても、2回送らないように（描き直しを待たずに分かる印）
  const sending = useRef(new Set<string>())
  // 取り下げを送っている間のカード。この間は、確かめを閉じない（閉じても送りは止まらず、閉じたカードが消えてしまうため）
  const withdrawSending = useRef(new Set<number>())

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
      const change = step.remove ? removeBang : addBang
      const updated = await change(placeId, notice.number, step.name)
      const at = Date.now()
      setUpdates((now) => remember(now, updated, at))
      if (!step.remove && !updated.again) playSound('bang')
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
      setExpanded((now) => new Set(now).add(notice.number))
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
    // 返信の欄を開く時は、取り下げの確かめを閉じる。閉じても、書きかけの一言は消えない（drafts は別に持つ）
    toggleReplying: (number: number) => {
      say(number, '')
      // 確かめが出ている間は、返信の欄は閉じているので、開く時（と、確かめが無い時の閉じる時）に、確かめを閉じて差し支えない
      if (!withdrawSending.current.has(number)) setWithdrawing((now) => without(now, number))
      if (!replying.has(number)) setExpanded((now) => new Set(now).add(number))
      setReplying((now) => toggled(now, number))
    },
    isWithdrawing: (number: number) => withdrawing.has(number),
    /** 取り下げの確かめを出す。そのカードの返信の欄は閉じる（相談の欄は、持ち主が閉じる） */
    askWithdraw: (number: number) => {
      say(number, '')
      setReplying((now) => without(now, number))
      setWithdrawing((now) => new Set(now).add(number))
    },
    cancelWithdraw: (number: number) => {
      if (!withdrawSending.current.has(number)) setWithdrawing((now) => without(now, number))
    },
    /** 取り下げを送り始めた・送り終えた（送っている間は、確かめを閉じない） */
    markWithdrawSending: (number: number, on: boolean) => {
      if (on) withdrawSending.current.add(number)
      else withdrawSending.current.delete(number)
    },
    draft: (number: number) => drafts.get(number) ?? '',
    write: (number: number, word: string) => setDrafts((now) => new Map(now).set(number, word)),
    message: (number: number) => messages.get(number) ?? '',
    isSending: (number: number) => sendingReply.has(number),
  }
}

export type CardTalk = ReturnType<typeof useCardTalk>
