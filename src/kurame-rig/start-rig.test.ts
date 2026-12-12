import { describe, expect, it, vi } from 'vitest'
import type { KurameApi, KurameHandle, KurameOptions } from './kurame.d.ts'
import { RIG_PAD, startRig, type RigDeps } from './start-rig.ts'

// 動く立ち絵を動かす・片づける仕組みを、ブラウザの代わりの物（Node の中の作り物）で確かめる
function setup({ reduced = false, canvas = true, mount = 'ok' as 'ok' | 'throw', load = 'ok' as 'ok' | 'fail' } = {}) {
  const listeners = new Set<() => void>()
  const media = {
    matches: reduced,
    addEventListener: (_type: 'change', fn: () => void) => void listeners.add(fn),
    removeEventListener: (_type: 'change', fn: () => void) => void listeners.delete(fn),
  }
  const canvases: { listeners: Record<string, () => void>; addEventListener(type: string, fn: () => void): void; removed: boolean; attrs: Record<string, string>; className: string; remove(): void; setAttribute(name: string, value: string): void }[] = []
  const handles: { destroyed: number }[] = []
  const mounted: { options: KurameOptions | undefined; canvas: unknown }[] = []
  const api: KurameApi = {
    mount: (c, _image, options) => {
      if (mount === 'throw') throw new Error('mount が失敗')
      const state = { destroyed: 0 }
      handles.push(state)
      mounted.push({ options, canvas: c })
      const handle: KurameHandle = { act: () => {}, setFull: () => {}, setStill: () => {}, destroy: () => void (state.destroyed += 1), mode: 'webgl' }
      return handle
    },
  }
  const loads = vi.fn(() => (load === 'fail' ? Promise.reject(new Error('読めない')) : Promise.resolve({ api, image: {} as HTMLImageElement })))
  const appended: unknown[] = []
  const box = { style: { cursor: 'grab' }, appendChild: (c: unknown) => void appended.push(c) } as unknown as HTMLElement
  const deps: RigDeps = {
    matchMedia: () => media,
    createCanvas: () => {
      if (!canvas) return null
      const c = {
        removed: false,
        attrs: {} as Record<string, string>,
        className: '',
        remove() {
          c.removed = true
        },
        setAttribute(name: string, value: string) {
          c.attrs[name] = value
        },
        addEventListener(type: string, fn: () => void) {
          c.listeners[type] = fn
        },
        listeners: {} as Record<string, () => void>,
      }
      canvases.push(c)
      return c as unknown as HTMLCanvasElement
    },
    load: loads,
    track: {} as Window,
    canvasClassName: 'canvas-class',
  }
  const ready: boolean[] = []
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
  return { box, deps, media, listeners, canvases, handles, mounted, loads, appended, ready, onReady: (on: boolean) => ready.push(on), flush }
}

describe('動く立ち絵を動かす仕組み（startRig）', () => {
  it('動きを減らす設定の時は、読み込まない（止まった絵のまま）', async () => {
    const s = setup({ reduced: true })
    const stop = startRig(s.box, s.deps, s.onReady)
    await s.flush()
    expect(s.loads).not.toHaveBeenCalled()
    expect(s.canvases).toHaveLength(0)
    stop()
  })

  it('動きを減らす設定かどうか分からない端末（matchMedia が無い）では、読み込まない', async () => {
    const s = setup()
    const stop = startRig(s.box, { ...s.deps, matchMedia: undefined }, s.onReady)
    await s.flush()
    expect(s.loads).not.toHaveBeenCalled()
    stop()
  })

  it('canvas を重ね、箱の上で押す・なでる（input）、窓全体で顔を向ける（track）、箱より広い分の余白（pad）を渡す。読み上げからは外す', async () => {
    const s = setup()
    startRig(s.box, s.deps, s.onReady)
    await s.flush()
    expect(s.canvases).toHaveLength(1)
    expect(s.appended).toEqual([s.canvases[0]])
    expect(s.canvases[0].attrs['aria-hidden']).toBe('true')
    expect(s.canvases[0].className).toBe('canvas-class')
    expect(s.mounted[0].options).toMatchObject({ full: true, pad: RIG_PAD, input: s.box, track: s.deps.track })
    // 箱より 12% ずつ広い canvas の中で、絵が箱とぴったり重なる余白（canvas の幅 1.24 のうち、絵は 1）
    expect(1 - 2 * RIG_PAD).toBeCloseTo(1 / 1.24, 10)
  })

  it('描けた事は、1 回目の onFrame でだけ知らせる', async () => {
    const s = setup()
    startRig(s.box, s.deps, s.onReady)
    await s.flush()
    expect(s.ready).toEqual([])
    const onFrame = s.mounted[0].options?.onFrame
    onFrame?.({})
    onFrame?.({})
    expect(s.ready).toEqual([true])
  })

  it('GPU の絵が失われたら止まった絵に戻り、戻ったら、次のフレームで動く立ち絵に戻る', async () => {
    const s = setup()
    startRig(s.box, s.deps, s.onReady)
    await s.flush()
    const onFrame = s.mounted[0].options?.onFrame
    onFrame?.({})
    s.canvases[0].listeners['webglcontextlost']()
    expect(s.ready).toEqual([true, false])
    onFrame?.({})
    expect(s.ready).toEqual([true, false, true])
  })

  it('片づけると、destroy を呼び、canvas を外し、止まった絵に戻す', async () => {
    const s = setup()
    const stop = startRig(s.box, s.deps, s.onReady)
    await s.flush()
    stop()
    expect(s.handles[0].destroyed).toBe(1)
    expect(s.canvases[0].removed).toBe(true)
    expect(s.ready.at(-1)).toBe(false)
    expect(s.listeners.size).toBe(0)
    expect((s.box.style as { cursor: string }).cursor).toBe('')
  })

  it('読み込みの途中で片づけると、canvas を作らない（画面が消えた後に動かない）', async () => {
    const s = setup()
    const stop = startRig(s.box, s.deps, s.onReady)
    stop()
    await s.flush()
    expect(s.canvases).toHaveLength(0)
    expect(s.handles).toHaveLength(0)
  })

  it('StrictMode のように、続けて 2 回 mount（1 回目はすぐ片づけ）しても、動いている物は 1 つだけ', async () => {
    const s = setup()
    const stop1 = startRig(s.box, s.deps, s.onReady)
    stop1()
    const stop2 = startRig(s.box, s.deps, s.onReady)
    await s.flush()
    expect(s.handles.filter((h) => h.destroyed === 0)).toHaveLength(1)
    expect(s.canvases.filter((c) => !c.removed)).toHaveLength(1)
    stop2()
    expect(s.handles.filter((h) => h.destroyed === 0)).toHaveLength(0)
    expect(s.canvases.every((c) => c.removed)).toBe(true)
  })

  it('動かせない時（canvas が使えない・読み込みに失敗・mount が例外）は、描けた事を知らせず、canvas を残さない', async () => {
    for (const options of [{ canvas: false }, { load: 'fail' as const }, { mount: 'throw' as const }]) {
      const s = setup(options)
      const stop = startRig(s.box, s.deps, s.onReady)
      await s.flush()
      expect(s.ready.filter(Boolean)).toEqual([])
      expect(s.canvases.filter((c) => !c.removed)).toHaveLength(0)
      stop()
    }
  })

  it('動きを減らす設定に替わったら止まった絵に戻り、戻ったらまた動く', async () => {
    const s = setup()
    startRig(s.box, s.deps, s.onReady)
    await s.flush()
    s.media.matches = true
    for (const fn of s.listeners) fn()
    expect(s.handles[0].destroyed).toBe(1)
    expect(s.canvases[0].removed).toBe(true)
    s.media.matches = false
    for (const fn of s.listeners) fn()
    await s.flush()
    expect(s.handles).toHaveLength(2)
    expect(s.canvases[1].removed).toBe(false)
  })
})
