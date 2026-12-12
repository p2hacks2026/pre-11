import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import CardWithdraw, { WithdrawButton, withdrawMessages } from './CardWithdraw.tsx'
import { historyWhat } from './history-rows.ts'
import { stillThere, withoutGone } from './review-notices.ts'
import type { Notice } from '../api/places.ts'

// 決まり「取り下げる」（画面の側）。ボタンの並びの「取り下げる」と、確かめの文。

const button = renderToString(<WithdrawButton onAsk={() => {}} />)
const confirm = renderToString(
  <StaticRouter location="/review/abc123">
    <CardWithdraw placeId="abc123" placePath="/review/abc123" number={3} onWithdrawn={() => {}} onClose={() => {}} onFailed={() => {}} />
  </StaticRouter>,
)

const notice = (number: number): Notice => ({ number, versionNumber: 1, lines: [], word: `一言 ${number}`, createdAt: '', createdBy: '', lit: false, answers: [], bangs: 1 })

describe('「取り下げる」ボタンと確かめ', () => {
  it('ボタンは「取り下げる」だけ（確かめの文と「やめる」は、押した後に出る別の部品）', () => {
    expect(button).toMatch(/<button[^>]*data-part="card-withdraw"[^>]*aria-label="取り下げる"[^>]*>/)
    expect(button).toContain('>とりさげる<')
    expect(button).not.toContain(withdrawMessages.confirm)
  })

  it('確かめは、文と、「取り下げる」「やめる」', () => {
    expect(confirm).toContain(withdrawMessages.confirm)
    expect(confirm).toMatch(/data-part="card-withdraw-yes"[^>]*>取り下げる</)
    expect(confirm).toMatch(/data-part="card-withdraw-cancel"[^>]*>やめる</)
  })

  it('確かめの文は、仕様書の文のとおり', () => {
    expect(withdrawMessages.confirm).toBe('この気づきを取り下げますか。取り下げると、元に戻せません')
  })
})

describe('変更の履歴の「取り下げた」', () => {
  it('取り下げた人の名前は別の欄に、気づきの番号は行の文に出る', () => {
    expect(historyWhat({ kind: 'notice_withdrawn', noticeNumber: 2, versionNumber: null })).toBe('取り下げた（気づき 2）')
  })
})

describe('取り下げた気づきを、画面から外す', () => {
  it('この画面で取り下げた気づきは、一覧から除く', () => {
    expect(withoutGone([notice(1), notice(2), notice(3)], new Set([2])).map((one) => one.number)).toEqual([1, 3])
    const all = [notice(1)]
    expect(withoutGone(all, new Set())).toBe(all)
  })

  it('この画面で置いた気づきが、読み直した場に無い時: 読み直し始める前に置いた物は、ほかの人が取り下げた物として出さない。読み直し始めた後に置いた物は、出す', () => {
    const placed = new Map([[2, 100], [4, 300]])
    // まだ読み直していない時は、全部出す
    expect(stillThere([notice(2)], [notice(1)], placed, null).map((one) => one.number)).toEqual([2])
    // 読み直し（200 に始めた）の場に 2 が無い: 100 に置いたので、取り下げられた。最後の番号でも、同じ
    expect(stillThere([notice(2)], [notice(1)], placed, 200)).toEqual([])
    expect(stillThere([notice(2)], [notice(1), notice(3)], placed, 200)).toEqual([])
    // 読み直した場に有る物と、読み直し始めた後に置いた物は、出す
    expect(stillThere([notice(2)], [notice(1), notice(2)], placed, 200).map((one) => one.number)).toEqual([2])
    expect(stillThere([notice(4)], [notice(1)], placed, 200).map((one) => one.number)).toEqual([4])
  })
})
