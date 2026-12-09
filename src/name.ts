// 決まり「名前を入れる」。入れた名前は、端末（ブラウザの localStorage）が覚える。
// ログインは作らない。同じ名前を入れた人は、同じ人として扱う（名前そのものを、人の印にする）。

export const nameMaxLength = 20
const storageKey = 'pre-11:name'

type NameStorage = Pick<Storage, 'getItem' | 'setItem'>

// localStorage が使えないブラウザ（止められている時など）では、開いている間だけ覚える
const memory = new Map<string, string>()
const memoryStorage: NameStorage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => {
    memory.set(key, value)
  },
}

// 端末の置き場所。サーバーの側で描く時（テストなど）は、無い
const deviceStorage = (): NameStorage | null => {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage ?? memoryStorage
  } catch {
    return memoryStorage
  }
}

export type NameCheck = { ok: true; name: string } | { ok: false; message: string }

// 前後の空白は除く。空白だけの名前は、空として扱う
export function checkName(input: string): NameCheck {
  const name = input.trim().slice(0, nameMaxLength)
  if (name === '') return { ok: false, message: '名前を入れてください' }
  return { ok: true, name }
}

export function readName(): string | null {
  const stored = deviceStorage()?.getItem(storageKey)
  if (stored == null) return null
  const checked = checkName(stored)
  return checked.ok ? checked.name : null
}

export function saveName(name: string): void {
  try {
    deviceStorage()?.setItem(storageKey, name)
  } catch {
    // 書けない時（容量が無い時など）は、開いている間だけ覚える
    memoryStorage.setItem(storageKey, name)
  }
}

// ブラウザで開いていて、まだ名前を入れていない時に、名前を聞く
export function needsName(): boolean {
  return deviceStorage() !== null && readName() === null
}
