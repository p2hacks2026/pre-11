import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enterPlace, leaveReview, readRecentPlaces, removeRecentPlace } from './recent-places.ts'

// 決まり「前に入った場」の、端末が覚える所。

let stored = new Map<string, string>()

beforeEach(() => {
  stored = new Map()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    },
  })
  leaveReview()
})
afterEach(() => vi.unstubAllGlobals())

const place = (id: string, tabs: string[] = [], repo?: string) => ({
  id,
  versions: [
    {
      number: 1,
      kind: 'image',
      fileName: `${id}.png`,
      fileUrl: '',
      createdAt: '',
      createdBy: '',
      ...(repo ? { github: { repo, branch: 'main', path: `${id}.png` } } : {}),
    },
  ],
  tabs: tabs.map((placeId) => ({ placeId, fileName: `${placeId}.png`, open: 0 })),
})
const ids = () => readRecentPlaces().map((one) => one.placeId)
/** はじめの画面を通って、場に入る */
const visit = (id: string, tabs: string[] = []) => {
  leaveReview()
  enterPlace(place(id, tabs))
}

describe('前に入った場を覚える', () => {
  it('最後に入った順に並び、もう一度入った場は、いちばん上に移る', () => {
    visit('a')
    visit('b')
    expect(ids()).toEqual(['b', 'a'])
    visit('a')
    expect(ids()).toEqual(['a', 'b'])
  })

  it('名前は1つ目の版のファイルの名前。GitHub の版で始まった場は、リポジトリの名前も覚える', () => {
    enterPlace(place('a', [], 'owner/app'))
    leaveReview()
    enterPlace(place('b'))
    expect(readRecentPlaces()).toEqual([
      { placeId: 'b', fileName: 'b.png', repo: null },
      { placeId: 'a', fileName: 'a.png', repo: 'owner/app' },
    ])
  })

  it('タブを替えて出た場は、覚えない。同じ場を出し直しても（読み直し・履歴から戻る）、順は変わらない', () => {
    enterPlace(place('a', ['a', 'b']))
    enterPlace(place('b', ['a', 'b']))
    enterPlace(place('b', ['a', 'b']))
    enterPlace(place('a', ['a', 'b']))
    expect(ids()).toEqual(['a'])
  })

  it('開いている間に増えたタブ（ほかの人が足した場）へ替えても、覚えない', () => {
    enterPlace(place('a', ['a']))
    enterPlace(place('a', ['a', 'b']))
    enterPlace(place('b', ['a', 'b']))
    expect(ids()).toEqual(['a'])
  })

  it('はじめに戻った後は、タブの場でも、入った場として覚える', () => {
    enterPlace(place('a', ['a', 'b']))
    visit('b', ['a', 'b'])
    expect(ids()).toEqual(['b', 'a'])
  })

  it('「＋」で作った場（前のタブに無かった場）は、覚える', () => {
    enterPlace(place('a', ['a']))
    enterPlace(place('c', ['a', 'c']))
    expect(ids()).toEqual(['c', 'a'])
  })

  it('20個まで。21個目に入ると、いちばん前に入った場が消える', () => {
    for (let n = 1; n <= 21; n += 1) visit(`p${n}`)
    expect(ids()).toHaveLength(20)
    expect(ids()[0]).toBe('p21')
    expect(ids()).not.toContain('p1')
  })

  it('「外す」で、一覧から消える', () => {
    visit('a')
    visit('b')
    removeRecentPlace('b')
    expect(ids()).toEqual(['a'])
  })

  it('覚え書きが壊れている時は、空として扱う', () => {
    stored.set('pre-11:recent-places', '{こわれた')
    expect(ids()).toEqual([])
    stored.set('pre-11:recent-places', JSON.stringify([{ placeId: 1 }, null, { placeId: 'a', fileName: 'a.png', repo: null }]))
    expect(ids()).toEqual(['a'])
  })

  it('端末に書けない時は、開いている間だけ覚える', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota')
        },
      },
    })
    visit('a')
    visit('b')
    expect(ids()).toEqual(['b', 'a'])
  })
})
