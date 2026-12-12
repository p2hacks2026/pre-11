import { describe, expect, it } from 'vitest'
import type { PlaceTab } from '../api/places.ts'
import { isScreenPath } from '../../shared/github.ts'
import { frameName, readScreenReport } from './html-frame.ts'
import { screenMessages, screenTarget } from './screen-move.ts'

// 決まり「移った先の画面」（画面の側）。移った時に、どのタブへ替えるか（替えない時は、触った状態にする）。

const app = { repo: 'o/app', branch: 'main', path: '/' }
const tab = (placeId: string, over: Partial<PlaceTab> = {}): PlaceTab => ({ placeId, fileName: 'app', open: 0, app, ...over })

describe('移った先のタブ（screenTarget）', () => {
  const tabs = [tab('first'), tab('cart', { fileName: '/cart', screen: '/cart' }), tab('cart2', { fileName: '/cart', screen: '/cart' }), tab('other', { app: { ...app, branch: 'dev' }, screen: '/pay' })]

  it('同じアプリに、同じ path のタブがあれば、そこへ替わる。2つある時は、作った順で先の方', () => {
    expect(screenTarget('/cart', tabs, 'first')).toEqual({ do: 'switch', placeId: 'cart' })
    expect(screenTarget('/', tabs, 'cart')).toEqual({ do: 'switch', placeId: 'first' })
    expect(screenTarget('/cart', tabs, 'cart2')).toEqual({ do: 'switch', placeId: 'cart' })
  })

  it('今のタブの画面と同じ path の時は、そのまま（元のタブは `/`）', () => {
    expect(screenTarget('/', tabs, 'first')).toEqual({ do: 'stay' })
    expect(screenTarget('/cart', tabs, 'cart')).toEqual({ do: 'stay' })
  })

  it('同じ path のタブが無い時は、移った状態。別のアプリのタブには替わらない', () => {
    expect(screenTarget('/pay', tabs, 'first')).toEqual({ do: 'moved' })
    expect(screenTarget('/x', tabs, 'cart')).toEqual({ do: 'moved' })
  })

  it('Web のアプリの版でない時（app が無い時）と、場がタブに無い時は、何もしない', () => {
    expect(screenTarget('/cart', [tab('plain', { app: undefined })], 'plain')).toEqual({ do: 'ignore' })
    expect(screenTarget('/cart', tabs, 'nowhere')).toEqual({ do: 'ignore' })
    expect(screenTarget('/cart', [], 'first')).toEqual({ do: 'ignore' })
  })
})

describe('移った先の文', () => {
  it('「画面を移りました（◯◯）。「気づきを追加」を押すと、この画面のタブができます」', () => {
    expect(screenMessages.moved('/cart')).toBe('画面を移りました（/cart）。「気づきを追加」を押すと、この画面のタブができます')
  })
})

describe('画面の path の形（isScreenPath）', () => {
  it('/ で始まり、? # 空白 \\ 制御文字を含まず、URL として読み直しても変わらない物だけ', () => {
    for (const ok of ['/', '/cart', '/a/b-c_d', '/%E3%82%AB', '/a.html']) expect(isScreenPath(ok), ok).toBe(true)
    for (const bad of ['', 'cart', '//evil.example/x', '/a/../b', '/a/./b', '/a?b', '/a#b', '/a b', '/a\\b', '/a\nb', `/${'a'.repeat(512)}`]) expect(isScreenPath(bad), bad).toBe(false)
  })
})

describe('枠とのやり取り', () => {
  it('枠から届く path の知らせは、形と大きさを確かめて読む', () => {
    const kind = 'pre-11:html-frame'
    expect(readScreenReport({ kind, screen: '/cart' })).toBe('/cart')
    for (const bad of [{ kind, screen: 'cart' }, { kind, screen: '/a?b' }, { kind, screen: '/a#b' }, { kind, screen: `/${'a'.repeat(600)}` }, { kind, screen: 3 }, { kind: 'x', screen: '/cart' }, { kind }, null, 'x']) {
      expect(readScreenReport(bad)).toBeNull()
    }
  })

  it('枠の名前: 画面の path と、「#」の飛び先を、改行でつなぐ。どちらも無い時は付けない', () => {
    expect(frameName(null, '')).toBeUndefined()
    expect(frameName('/cart', '')).toBe('pre-11:screen:/cart')
    expect(frameName(null, '#top')).toBe('pre-11:hash:#top')
    expect(frameName('/cart', '#top')).toBe('pre-11:screen:/cart\npre-11:hash:#top')
  })
})
