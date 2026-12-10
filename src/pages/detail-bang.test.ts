import { describe, expect, it } from 'vitest'
import { beforeBang } from './detail-bang.ts'

describe('「!」を足すボタンを押した時（beforeBang）', () => {
  const base = { name: '見る人', hasNotice: true, sending: false }

  it('名前があれば、その名前で足して送る（置いた人かどうかは比べない）', () => {
    expect(beforeBang(base)).toEqual({ do: 'send', name: '見る人' })
    expect(beforeBang({ ...base, name: '  別の人 ' })).toEqual({ do: 'send', name: '別の人' })
  })

  it('名前を入れていない端末では、名前を入れる画面へ移る', () => {
    expect(beforeBang({ ...base, name: '  ' })).toEqual({ do: 'go', to: '/name' })
  })

  it('気づきが無い時と、送っている途中の時は、何もしない', () => {
    expect(beforeBang({ ...base, hasNotice: false })).toEqual({ do: 'none' })
    expect(beforeBang({ ...base, sending: true })).toEqual({ do: 'none' })
  })
})
