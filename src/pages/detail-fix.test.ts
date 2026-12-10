import { describe, expect, it } from 'vitest'
import { beforeFix } from './detail-fix.ts'

describe('「直す!」・「「直す!」を外す」を押した時（beforeFix）', () => {
  const base = { fixed: false, name: '見る人', hasNotice: true, sending: false }

  it('付いていない時は付け、付いている時は外す', () => {
    expect(beforeFix(base)).toEqual({ do: 'send', fixed: true, name: '見る人' })
    expect(beforeFix({ ...base, fixed: true })).toEqual({ do: 'send', fixed: false, name: '見る人' })
  })

  it('名前を入れていない端末は、名前を入れる画面へ', () => {
    expect(beforeFix({ ...base, name: '  ' })).toEqual({ do: 'go', to: '/name' })
  })

  it('気づきが無い時と、変えている途中は、何もしない（2回送らない）', () => {
    expect(beforeFix({ ...base, hasNotice: false })).toEqual({ do: 'none' })
    expect(beforeFix({ ...base, sending: true })).toEqual({ do: 'none' })
  })
})
