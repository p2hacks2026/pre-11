import { describe, expect, it } from 'vitest'
import { historyWhat, historyWhen } from './history-rows.ts'

describe('変更の履歴の1行の出し方', () => {
  it('気づきに関わる行には、気づきの番号が出る', () => {
    expect(historyWhat({ kind: 'fix_added', noticeNumber: 2, versionNumber: null })).toBe('「直す!」を付けた（気づき 2）')
    expect(historyWhat({ kind: 'fix_removed', noticeNumber: 1, versionNumber: null })).toBe('「直す!」を外した（気づき 1）')
    expect(historyWhat({ kind: 'notice_placed', noticeNumber: 3, versionNumber: null })).toBe('気づきを置いた（気づき 3）')
    expect(historyWhat({ kind: 'answer_placed', noticeNumber: 1, versionNumber: null })).toBe('返信を置いた（気づき 1）')
    expect(historyWhat({ kind: 'bang_added', noticeNumber: 1, versionNumber: null })).toBe('「たしかに」を足した（気づき 1）')
    expect(historyWhat({ kind: 'bang_removed', noticeNumber: 1, versionNumber: null })).toBe('「たしかに」を取り消した（気づき 1）')
    expect(historyWhat({ kind: 'solved', noticeNumber: 1, versionNumber: null })).toBe('解決した（気づき 1）')
  })

  it('版に関わる行には、版の番号が出る', () => {
    expect(historyWhat({ kind: 'place_created', noticeNumber: null, versionNumber: 1 })).toBe('場を作った（版 1）')
    expect(historyWhat({ kind: 'version_added', noticeNumber: null, versionNumber: 2 })).toBe('直した画面を足した（版 2）')
  })

  it('いつは、日本の時刻で出す', () => {
    expect(historyWhen('2026-12-09T06:20:00.000Z')).toBe('12月9日 15:20')
    expect(historyWhen('2026-12-09T15:05:00.000Z')).toBe('12月10日 00:05')
  })
})
