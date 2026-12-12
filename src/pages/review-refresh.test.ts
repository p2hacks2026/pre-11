import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Place } from '../api/places.ts'
import { hasNewVersion, refreshIntervalMs, startRefreshing, withVersions, type VisibilityDocument } from './review-refresh.ts'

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
  it('15秒ごとに読み直す', () => {
    expect(refreshIntervalMs).toBe(15_000)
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

describe('決まり「更新」: 画面に出ていない間は読まない', () => {
  afterEach(() => vi.useRealTimers())

  /** 隠れる・戻るを起こせる、作り物の document */
  function fakeDocument(state: 'visible' | 'hidden') {
    const listeners = new Set<() => void>()
    const doc = {
      visibilityState: state,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    }
    return {
      doc: doc as unknown as VisibilityDocument,
      listeners,
      set(next: 'visible' | 'hidden') {
        doc.visibilityState = next
        for (const listener of [...listeners]) listener()
      },
    }
  }

  it('出ている間は、15秒ごとに読む', () => {
    vi.useFakeTimers()
    const fake = fakeDocument('visible')
    const poll = vi.fn()
    startRefreshing(poll, fake.doc)
    vi.advanceTimersByTime(14_999)
    expect(poll).toHaveBeenCalledTimes(0)
    vi.advanceTimersByTime(1)
    expect(poll).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(30_000)
    expect(poll).toHaveBeenCalledTimes(3)
  })

  it('隠れている間は読まない。戻った時にすぐ1回読んで、そこからまた15秒ごとに読む', () => {
    vi.useFakeTimers()
    const fake = fakeDocument('visible')
    const poll = vi.fn()
    startRefreshing(poll, fake.doc)
    fake.set('hidden')
    vi.advanceTimersByTime(120_000)
    expect(poll).toHaveBeenCalledTimes(0)
    fake.set('visible')
    expect(poll).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(14_999)
    expect(poll).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(poll).toHaveBeenCalledTimes(2)
  })

  it('隠れたまま開いた時は読まず、戻った時にすぐ1回読む', () => {
    vi.useFakeTimers()
    const fake = fakeDocument('hidden')
    const poll = vi.fn()
    startRefreshing(poll, fake.doc)
    vi.advanceTimersByTime(60_000)
    expect(poll).toHaveBeenCalledTimes(0)
    fake.set('visible')
    expect(poll).toHaveBeenCalledTimes(1)
  })

  it('出たままの通知では、重ねて読まない', () => {
    vi.useFakeTimers()
    const fake = fakeDocument('visible')
    const poll = vi.fn()
    startRefreshing(poll, fake.doc)
    fake.set('visible')
    expect(poll).toHaveBeenCalledTimes(0)
  })

  it('止めると、読まず、聞き耳も外す', () => {
    vi.useFakeTimers()
    const fake = fakeDocument('visible')
    const poll = vi.fn()
    const stop = startRefreshing(poll, fake.doc)
    stop()
    vi.advanceTimersByTime(60_000)
    expect(poll).toHaveBeenCalledTimes(0)
    expect(fake.listeners.size).toBe(0)
  })
})
