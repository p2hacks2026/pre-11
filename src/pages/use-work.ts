import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { setWorking } from '../api/places.ts'
import { readName } from '../name.ts'
import { talkMessages } from './card-talk.ts'
import { type WorkChange, workMessages } from './work.ts'

// 決まり「取り組む」の様子。カードごとに持つ（気づきの番号で分ける）。

type Input = {
  placeId: string | undefined
  placePath: string
  /** 読んである気づきの一覧（読み直すと別の物になる） */
  source: unknown
  /** カードに文を出す */
  say: (number: number, message: string) => void
}

export function useWork({ placeId, placePath, source, say }: Input) {
  const navigate = useNavigate()
  const [changes, setChanges] = useState<ReadonlyMap<number, WorkChange>>(new Map())
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set())
  // 続けて押しても、2回送らないように（描き直しを待たずに分かる印）
  const sending = useRef(new Set<number>())
  // 送っている間に読み直しがあっても、返ってきた札は、いちばん新しい一覧に重ねる
  const latest = useRef(source)
  useEffect(() => {
    latest.current = source
  }, [source])

  async function change(number: number, working: boolean) {
    if (!placeId || sending.current.has(number)) return
    const name = readName()
    // 名前を入れたら、この場に戻る
    if (!name) return navigate('/name', { state: { from: placePath } })
    sending.current.add(number)
    setBusy(new Set(sending.current))
    say(number, '')
    try {
      const notice = await setWorking(placeId, number, working, name)
      setChanges((now) => new Map(now).set(number, { source: latest.current, workingBy: notice.workingBy ?? null }))
    } catch (error) {
      say(number, error instanceof Error && error.message === 'solved' ? talkMessages.solved : workMessages.failed)
    } finally {
      sending.current.delete(number)
      setBusy(new Set(sending.current))
    }
  }

  return { changes, change, isBusy: (number: number) => busy.has(number) }
}
