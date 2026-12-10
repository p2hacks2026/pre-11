import { describe, expect, it } from 'vitest'
import type { Place } from '../api/places.ts'
import { hasNewVersion, refreshIntervalMs, withVersions } from './review-refresh.ts'

const version = (number: number) => ({ number, kind: 'image', fileName: `${number}.png`, fileUrl: `/f/${number}`, createdAt: '', createdBy: '作る人' })
const notice = (number: number, lit: boolean) => ({ number, versionNumber: 1, lines: [], word: '', createdAt: '', createdBy: '見る人', lit, bangs: 1, answers: [] })
const place = (versions: number, notices: ReturnType<typeof notice>[] = []): Place => ({
  id: 'abc',
  createdAt: '',
  createdBy: '作る人',
  versions: Array.from({ length: versions }, (_, index) => version(index + 1)),
  notices,
})

describe('決まり「更新」', () => {
  it('1分ごとに読み直す', () => {
    expect(refreshIntervalMs).toBe(60_000)
  })

  it('読み直した気づきと明かりは、そのまま出す', () => {
    const fresh = place(1, [notice(1, true), notice(2, false)])
    expect(withVersions(fresh, 1)).toBe(fresh)
    expect(hasNewVersion(fresh, 1)).toBe(false)
  })

  it('ほかの人が足した版は、押すまで並べない（見ている位置は変わらない）。「新しい版があります」が出る', () => {
    const fresh = place(2, [notice(1, false)])
    const shown = withVersions(fresh, 1)
    expect(shown.versions.map((one) => one.number)).toEqual([1])
    expect(shown.notices).toEqual(fresh.notices)
    expect(hasNewVersion(fresh, 1)).toBe(true)
  })

  it('押した後は、新しい版も並ぶ', () => {
    const fresh = place(2)
    expect(withVersions(fresh, 2).versions.map((one) => one.number)).toEqual([1, 2])
    expect(hasNewVersion(fresh, 2)).toBe(false)
  })

  it('場が無い時は、新しい版は無い', () => {
    expect(hasNewVersion(null, 0)).toBe(false)
  })
})
