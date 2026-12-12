import { describe, expect, it } from 'vitest'
import type { PlaceTab } from '../api/places.ts'
import { isScreenPath } from '../../shared/github.ts'
import { frameName, readScreenReport } from './html-frame.ts'
import { addTarget, screenMessages, screenTarget } from './screen-move.ts'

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

  it('場がタブに無い時は、何もしない', () => {
    expect(screenTarget('/cart', tabs, 'nowhere')).toEqual({ do: 'ignore' })
    expect(screenTarget('/cart', [], 'first')).toEqual({ do: 'ignore' })
  })
})

describe('GitHub の出どころが無いタブ（Kotlin の版と、ふつうの HTML の版）の、移った先のタブ（screenTarget）', () => {
  // 元のタブ（first）と、そこから作った移った先のタブ。同じアプリは、元のタブ（screenOf。元のタブ自身は自分の場）で見分ける
  const plain = (placeId: string, over: Partial<PlaceTab> = {}): PlaceTab => ({ placeId, fileName: 'a.html', open: 0, ...over })
  const tabs = [
    plain('first'),
    plain('cart', { fileName: '/cart', screen: '/cart', screenOf: 'first' }),
    plain('cart2', { fileName: '/cart', screen: '/cart', screenOf: 'first' }),
    plain('second'),
    plain('second-pay', { fileName: '/pay', screen: '/pay', screenOf: 'second' }),
  ]

  it('同じ元のタブの、同じ path のタブがあれば、そこへ替わる。2つある時は、作った順で先の方', () => {
    expect(screenTarget('/cart', tabs, 'first')).toEqual({ do: 'switch', placeId: 'cart' })
    expect(screenTarget('/', tabs, 'cart')).toEqual({ do: 'switch', placeId: 'first' })
    expect(screenTarget('/cart', tabs, 'cart2')).toEqual({ do: 'switch', placeId: 'cart' })
  })

  it('今のタブの画面と同じ path の時は、そのまま', () => {
    expect(screenTarget('/', tabs, 'first')).toEqual({ do: 'stay' })
    expect(screenTarget('/cart', tabs, 'cart')).toEqual({ do: 'stay' })
  })

  it('同じ path のタブが無い時は、移った状態。別の元のタブ（別のアプリ）のタブには替わらない', () => {
    expect(screenTarget('/pay', tabs, 'first')).toEqual({ do: 'moved' })
    expect(screenTarget('/pay', tabs, 'cart')).toEqual({ do: 'moved' })
    expect(screenTarget('/pay', tabs, 'second')).toEqual({ do: 'switch', placeId: 'second-pay' })
    expect(screenTarget('/cart', tabs, 'second')).toEqual({ do: 'moved' })
  })

  it('Web のアプリのタブと、GitHub の出どころが無いタブは、混ざらない', () => {
    const mixed = [...tabs, tab('app-first'), tab('app-cart', { screen: '/cart' })]
    expect(screenTarget('/cart', mixed, 'app-first')).toEqual({ do: 'switch', placeId: 'app-cart' })
    expect(screenTarget('/cart', mixed, 'first')).toEqual({ do: 'switch', placeId: 'cart' })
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

it('Web アプリの表示を保ち、path が届いた場合は専用タブを優先する', () => {
  expect(addTarget(null, true)).toEqual({ kind: 'current' })
  expect(addTarget('/cart', true)).toEqual({ kind: 'tab', path: '/cart' })
  expect(addTarget(null, false)).toEqual({ kind: 'initial' })
})
