import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SoundToggle from './pages/SoundToggle.tsx'
import { playSound, resetSoundForTest, setSound, soundOn, tunes, type SoundKind } from './sound.ts'

// 決まり「効果音」。Web Audio は偽物にする

type Fake = { constructed: number; oscillators: { start: ReturnType<typeof vi.fn>; frequency: { value: number }; type: string }[] }

function stubAudio(options: { throws?: boolean } = {}): Fake {
  const fake: Fake = { constructed: 0, oscillators: [] }
  class FakeContext {
    currentTime = 0
    state = 'running'
    destination = {}
    constructor() {
      fake.constructed += 1
      if (options.throws) throw new Error('no audio')
    }
    resume() {
      return Promise.resolve()
    }
    createGain() {
      return { gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() }
    }
    createOscillator() {
      const oscillator = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), frequency: { value: 0 }, type: '' }
      fake.oscillators.push(oscillator)
      return oscillator
    }
  }
  const store = new Map<string, string>()
  vi.stubGlobal('window', {
    AudioContext: FakeContext,
    localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) },
  })
  return fake
}

beforeEach(() => resetSoundForTest())
afterEach(() => vi.unstubAllGlobals())

const kinds: SoundKind[] = ['put', 'bang', 'solved']

describe('音の並び', () => {
  it('どれも、2〜3 音で、1 秒より短い。正弦波か三角波', () => {
    for (const kind of kinds) {
      const { wave, notes } = tunes[kind]
      expect(['sine', 'triangle']).toContain(wave)
      expect(notes.length).toBeGreaterThanOrEqual(2)
      expect(notes.length).toBeLessThanOrEqual(3)
      expect(Math.max(...notes.map(([, start, length]) => start + length))).toBeLessThan(1)
    }
  })
})

describe('音が切（初めの状態）', () => {
  it('初めは切。鳴らさず、AudioContext も作らない', () => {
    const fake = stubAudio()
    expect(soundOn()).toBe(false)
    for (const kind of kinds) playSound(kind)
    expect(fake.constructed).toBe(0)
    expect(fake.oscillators).toHaveLength(0)
  })

  it('入にして、切に戻すと、また鳴らさない', () => {
    const fake = stubAudio()
    setSound(true)
    setSound(false)
    const made = fake.constructed
    playSound('put')
    expect(fake.oscillators).toHaveLength(0)
    expect(fake.constructed).toBe(made)
  })
})

describe('音が入', () => {
  it('入・切は、端末が覚える（覚えた後は、入のまま）', () => {
    stubAudio()
    setSound(true)
    expect(soundOn()).toBe(true)
    resetSoundForTest()
    expect(soundOn()).toBe(true)
  })

  it('場面ごとに、音の数だけ鳴る。AudioContext は 1 つを使い回す', () => {
    const fake = stubAudio()
    setSound(true)
    for (const kind of kinds) {
      const before = fake.oscillators.length
      playSound(kind)
      expect(fake.oscillators.length - before).toBe(tunes[kind].notes.length)
    }
    expect(fake.constructed).toBe(1)
    expect(fake.oscillators.every((one) => one.start.mock.calls.length === 1)).toBe(true)
  })
})

describe('音を出せない端末', () => {
  it('AudioContext が無くても、例外を出さない', () => {
    vi.stubGlobal('window', { localStorage: { getItem: () => 'on', setItem: () => {} } })
    expect(() => {
      setSound(true)
      for (const kind of kinds) playSound(kind)
    }).not.toThrow()
  })

  it('AudioContext を作るのに失敗しても、例外を出さない（何度も作ろうとしない）', () => {
    const fake = stubAudio({ throws: true })
    expect(() => {
      setSound(true)
      for (const kind of kinds) playSound(kind)
    }).not.toThrow()
    expect(fake.constructed).toBe(1)
  })

  it('端末に覚えさせられなくても（localStorage が使えない）、開いている間は、入にできて鳴る', () => {
    const fake = stubAudio()
    vi.stubGlobal('window', { ...(globalThis as unknown as { window: object }).window, localStorage: { getItem: () => null, setItem: () => { throw new Error('blocked') } } })
    expect(() => setSound(true)).not.toThrow()
    expect(soundOn()).toBe(true)
    playSound('put')
    expect(fake.oscillators).toHaveLength(tunes.put.notes.length)
  })

  it('window が無い（サーバーで描く時）でも、例外を出さない', () => {
    expect(soundOn()).toBe(false)
    expect(() => playSound('put')).not.toThrow()
  })
})

describe('「音」の切り替え', () => {
  it('初めは切。aria-pressed が false で、名前は「音」', () => {
    const html = renderToString(<SoundToggle />)
    expect(html).toContain('aria-pressed="false"')
    expect(html).toContain('data-part="sound-toggle"')
    expect(html).toContain('切')
  })

  it('覚えていた入の時は、aria-pressed が true', () => {
    stubAudio()
    setSound(true)
    const html = renderToString(<SoundToggle />)
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('入')
  })
})
