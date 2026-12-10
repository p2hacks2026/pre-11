import { describe, expect, it } from 'vitest'
import { countNotices } from './review-counts.ts'

describe('決まり「数」（countNotices）', () => {
  it('気づきが無い時は、どちらも 0', () => {
    expect(countNotices([])).toEqual({ notices: 0, lit: 0 })
  })

  it('気づきを2つ置いて、1つの明かりを点けると、気づきの数が 2、明かりが点いた数が 1', () => {
    expect(
      countNotices([
        { number: 1, lit: true },
        { number: 2, lit: false },
      ]),
    ).toEqual({ notices: 2, lit: 1 })
  })

  it('明かりを消すと、点いた数が減る（今の気づきから数え直す）', () => {
    expect(countNotices([{ number: 1, lit: false }, { number: 2, lit: false }])).toEqual({ notices: 2, lit: 0 })
  })

  it('同じ番号の気づきは、1つと数える', () => {
    expect(countNotices([{ number: 1, lit: true }, { number: 1, lit: true }])).toEqual({ notices: 1, lit: 1 })
  })
})
