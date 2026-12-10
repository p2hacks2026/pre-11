// HTML の版の、中身の高さ（決まり「描くと触る」「線と画面の位置」）。
// HTML は閉じた枠（sandbox）の中で動くので、外から中身の高さを測れない。
// そこで、HTML の終わりに、開いた時の中身の高さを外へ知らせる、短いスクリプトを足してから出す。
// 足すのは、高さを知らせることだけ。HTML の見た目と動きは変えない。

/** 高さの知らせの、印の語 */
export const HEIGHT_MESSAGE = 'pre-11:html-height'

/** 枠の高さの上限（CSS の px）。とても長い HTML で、端末が重くならないように */
export const MAX_HTML_HEIGHT = 20000

// 開き終えた時の、中身の高さを、1回だけ知らせる。中身は英数字だけなので、どの文字コードの HTML に足しても崩れない
const reportScript = `<script>(function(){function r(){var d=document.documentElement,b=document.body;parent.postMessage({kind:'${HEIGHT_MESSAGE}',height:Math.max(d?d.scrollHeight:0,b?b.scrollHeight:0)},'*')}if(document.readyState==='complete')r();else addEventListener('load',r)})()</script>`

/** HTML の終わりに、高さを知らせるスクリプトを足す。UTF-16 の HTML（頭に FF FE か FE FF）には足さない（足すと崩れるため） */
export function withHeightReport(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return bytes
  const script = new TextEncoder().encode(reportScript)
  const joined = new Uint8Array(bytes.byteLength + script.byteLength)
  joined.set(bytes)
  joined.set(script, bytes.byteLength)
  return joined
}

/**
 * 届いた知らせから、枠の高さを決める。高さの知らせでない物は null。
 * 画面1つ分（minHeight）より低い HTML も、画面1つ分の高さにする。上限より高い所は、出さない
 */
export function contentHeightOf(data: unknown, minHeight: number): number | null {
  if (typeof data !== 'object' || data === null) return null
  const { kind, height } = data as { kind?: unknown; height?: unknown }
  if (kind !== HEIGHT_MESSAGE || typeof height !== 'number' || !Number.isFinite(height)) return null
  return Math.min(MAX_HTML_HEIGHT, Math.max(minHeight, Math.ceil(height)))
}
