import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkName, nameMaxLength, needsName, readName, saveName } from './name.ts'

// ブラウザの localStorage の代わり
const fakeDevice = () => {
  const items = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value)
    },
  }
  vi.stubGlobal('window', { localStorage })
  return items
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('決まり「名前を入れる」', () => {
  it('名前が空の時は、進まず、「名前を入れてください」と出る', () => {
    expect(checkName('')).toEqual({ ok: false, message: '名前を入れてください' })
    expect(checkName('   ')).toEqual({ ok: false, message: '名前を入れてください' })
  })

  it('名前は20文字まで', () => {
    expect(nameMaxLength).toBe(20)
    expect(checkName('あ'.repeat(20))).toEqual({ ok: true, name: 'あ'.repeat(20) })
    expect(checkName('あ'.repeat(21))).toEqual({ ok: true, name: 'あ'.repeat(20) })
  })

  it('名前を入れていない端末では、名前を聞く', () => {
    fakeDevice()
    expect(readName()).toBeNull()
    expect(needsName()).toBe(true)
  })

  it('入れた名前を端末が覚え、次に開いた時は聞かない', () => {
    const items = fakeDevice()
    saveName('さいぞう')
    expect([...items.values()]).toEqual(['さいぞう'])
    expect(readName()).toBe('さいぞう')
    expect(needsName()).toBe(false)
  })

  it('同じ名前を入れた人は、同じ人として扱う（前後の空白は除いて、名前そのものを覚える）', () => {
    expect(checkName(' さいぞう ')).toEqual(checkName('さいぞう'))
  })

  it('サーバーの側で描く時（ブラウザでない時）は、名前を聞かない', () => {
    expect(needsName()).toBe(false)
  })
})
