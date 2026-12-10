import { describe, expect, it } from 'vitest'
import { beforeLight } from './detail-light.ts'

describe('明かりを点ける・消すを押した時（beforeLight）', () => {
  const base = { lit: false, name: '見る人', hasNotice: true, sending: false }

  it('消えている時は点け、点いている時は消す', () => {
    expect(beforeLight(base)).toEqual({ do: 'send', lit: true, name: '見る人' })
    expect(beforeLight({ ...base, lit: true })).toEqual({ do: 'send', lit: false, name: '見る人' })
  })

  it('名前を入れていない端末は、名前を入れる画面へ', () => {
    expect(beforeLight({ ...base, name: '  ' })).toEqual({ do: 'go', to: '/name' })
  })

  it('気づきが無い時と、変えている途中は、何もしない（2回送らない）', () => {
    expect(beforeLight({ ...base, hasNotice: false })).toEqual({ do: 'none' })
    expect(beforeLight({ ...base, sending: true })).toEqual({ do: 'none' })
  })
})
