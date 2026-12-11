import { describe, expect, it } from 'vitest'
import { type KeyPress, isSendKey, isTypingField, isUndoKey } from './keys.ts'

// 決まり「一言」「ミニメモ」: ⌘（Mac）か Ctrl（ほか）と、Enter・Z

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  isComposing: false,
  keyCode: 0,
  ...more,
})

describe('送るキー', () => {
  it('Ctrl＋Enter と ⌘＋Enter は送る。Enter だけと、Shift＋Enter は送らない（改行）', () => {
    expect(isSendKey(press('Enter', { ctrlKey: true }))).toBe(true)
    expect(isSendKey(press('Enter', { metaKey: true }))).toBe(true)
    expect(isSendKey(press('Enter'))).toBe(false)
    expect(isSendKey(press('Enter', { shiftKey: true }))).toBe(false)
    expect(isSendKey(press('a', { ctrlKey: true }))).toBe(false)
  })

  it('日本語の変換中の Enter では送らない', () => {
    expect(isSendKey(press('Enter', { ctrlKey: true, isComposing: true }))).toBe(false)
    expect(isSendKey(press('Enter', { metaKey: true, keyCode: 229 }))).toBe(false)
  })
})

describe('もどすキー', () => {
  it('Ctrl＋Z と ⌘＋Z。Z だけ、Shift を足した物は、違う', () => {
    expect(isUndoKey(press('z', { ctrlKey: true }))).toBe(true)
    expect(isUndoKey(press('Z', { metaKey: true }))).toBe(true)
    expect(isUndoKey(press('z'))).toBe(false)
    expect(isUndoKey(press('Z', { ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isUndoKey(press('z', { ctrlKey: true, isComposing: true }))).toBe(false)
  })

  it('字を打つ欄では効かせない', () => {
    expect(isTypingField({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isTypingField({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(isTypingField({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isTypingField({ tagName: 'INPUT', type: 'checkbox' })).toBe(false)
    expect(isTypingField({ tagName: 'BUTTON' })).toBe(false)
    expect(isTypingField({ tagName: 'BODY' })).toBe(false)
    expect(isTypingField(null)).toBe(false)
  })
})
