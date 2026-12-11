import { type KeyboardEvent, type ReactElement, isValidElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import DraftCard from './DraftCard.tsx'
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

/** 部品の中の、一言の欄の onKeyDown を取り出す（DraftCard は、フックを使わないので、そのまま呼べる） */
function wordKeyDown(node: unknown): ((event: KeyboardEvent) => void) | undefined {
  if (Array.isArray(node)) return node.map(wordKeyDown).find(Boolean)
  if (!isValidElement(node)) return undefined
  const { type, props } = node as ReactElement<{ onKeyDown?: (event: KeyboardEvent) => void; children?: unknown }>
  return type === 'textarea' ? props.onKeyDown : wordKeyDown(props.children)
}

describe('置く途中のカードの一言の欄', () => {
  const pressIn = (more: Partial<KeyPress>, busy = false) => {
    const onPut = vi.fn()
    const preventDefault = vi.fn()
    wordKeyDown(DraftCard({ word: '一言', message: '', onWord: () => {}, onPut, onCancel: () => {}, busy }))?.({
      nativeEvent: press('Enter', more),
      preventDefault,
    } as unknown as KeyboardEvent)
    return [onPut.mock.calls.length, preventDefault.mock.calls.length]
  }

  it('Ctrl／⌘＋Enter で「のせる」。Enter だけは、改行のまま。送っている間は、もう送らない', () => {
    expect(pressIn({ ctrlKey: true })).toEqual([1, 1])
    expect(pressIn({ metaKey: true })).toEqual([1, 1])
    expect(pressIn({})).toEqual([0, 0])
    expect(pressIn({ ctrlKey: true }, true)).toEqual([0, 1])
  })
})
