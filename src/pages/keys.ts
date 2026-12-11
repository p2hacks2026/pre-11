// 決まり「一言」「ミニメモ」のキー。⌘（Mac）か Ctrl（ほか）を押しながら、Enter（送る）か Z（もどす）。
// 判断は、画面の部品の外に置く。計算だけなので、テストで確かめられる。

export type KeyPress = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'isComposing' | 'keyCode'>

/** 日本語の変換中のキー（Safari は、変換を決める Enter で isComposing が false になるので、keyCode の 229 も見る） */
const composing = (press: KeyPress) => press.isComposing || press.keyCode === 229

/** 「のせる」「送信」を押したのと同じになるキー。Enter だけの時は、改行（false） */
export function isSendKey(press: KeyPress): boolean {
  return press.key === 'Enter' && (press.ctrlKey || press.metaKey) && !press.altKey && !composing(press)
}

/** 「もどす」を押したのと同じになるキー。Shift を足した物（やり直し）は、含めない */
export function isUndoKey(press: KeyPress): boolean {
  return press.key.toLowerCase() === 'z' && (press.ctrlKey || press.metaKey) && !press.shiftKey && !press.altKey && !composing(press)
}

/** 字を打つ欄ではない input */
const notTyping = ['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit']

/** 字を打つ欄か（その中の ⌘／Ctrl＋Z は、字を戻すキーのままにする） */
export function isTypingField(target: unknown): boolean {
  const element = target as { tagName?: string; type?: string; isContentEditable?: boolean } | null
  if (!element) return false
  if (element.isContentEditable || element.tagName === 'TEXTAREA') return true
  return element.tagName === 'INPUT' && !notTyping.includes(element.type ?? 'text')
}
