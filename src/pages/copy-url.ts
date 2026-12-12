// 決まり「場の URL と合言葉」: 場の URL の隣の「コピー」。場の URL だけを、端末のクリップボードに入れる（合言葉は、コピーしない）。
// 入れられたかどうかの判断を、画面の部品（CopyUrl.tsx）の外に置く。テストで確かめられる。

export const copyMessages = {
  copied: 'コピーしました',
  failed: 'コピーできませんでした',
}

/** 文を出している長さ（ミリ秒） */
export const copyMessageMs = 2000

/** クリップボードに書く口（navigator.clipboard の writeText と同じ形） */
export type ClipboardWriter = { writeText: (text: string) => Promise<void> } | undefined

/** 場の URL をクリップボードに入れる。入れられたら true。口が無い時（許されない所）や、書けなかった時は false */
export async function copyUrl(url: string, clipboard: ClipboardWriter): Promise<boolean> {
  try {
    if (!clipboard) return false
    await clipboard.writeText(url)
    return true
  } catch {
    return false
  }
}
