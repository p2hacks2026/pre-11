// HTML の版の、枠とのやり取り（決まり「描くと触る」「線と画面の位置」）。
// HTML は閉じた枠（sandbox）の中で動くので、外から中身の高さも、送った位置も分からない。
// そこで、HTML の終わりに短いスクリプトを足してから出す。足したスクリプトは、次の3つだけをする。
//   1. 開き終えた時に、中身の高さと、送った位置を、外へ知らせる
//   2. 中身を送った時に、送った位置を、外へ知らせる（線と印を、中身と一緒に動かすため）
//   3. 外から言われた位置まで、中身を送る（読み直して最初の状態に戻した時に、送った位置に戻すため）
// あわせて、HTML の中のスクロールバーを隠す（スクロールバーが幅を取る端末と取らない端末で、折り返しの位置が変わらないように）。
// 枠の大きさは、選んだ幅の画面1つ分のまま変えない（100vh などで作った HTML の見た目を変えないため）。

/** やり取りの、印の語 */
export const FRAME_MESSAGE = 'pre-11:html-frame'

/** 中身の高さの上限（CSS の px）。とても長い HTML で、端末が重くならないように */
export const MAX_HTML_HEIGHT = 20000

// 中身は英数字と記号だけなので、どの文字コードの HTML に足しても崩れない
const frameScript = `<style>html{scrollbar-width:none}html::-webkit-scrollbar{display:none}</style><script>(function(){const k='${FRAME_MESSAGE}';function send(m){m.kind=k;parent.postMessage(m,'*')}function size(){const d=document.documentElement,b=document.body;return Math.max(d?d.scrollHeight:0,b?b.scrollHeight:0)}addEventListener('message',function(e){const m=e.data;if(e.source===parent&&m&&m.kind===k&&typeof m.scrollTo==='number')scrollTo(0,m.scrollTo)});addEventListener('scroll',function(){send({scroll:scrollY})},{passive:true});function ready(){send({height:size(),scroll:scrollY})}if(document.readyState==='complete')ready();else addEventListener('load',ready)})()</script>`

/**
 * 出す HTML の中身。HTML の終わりに、上のスクリプトを足す（写さずに、つなげて出す）。
 * UTF-16 の HTML（頭に FF FE か FE FF）には足さない（足すと崩れるため）
 */
export function htmlParts(bytes: Uint8Array<ArrayBuffer>): BlobPart[] {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return [bytes]
  return [bytes, frameScript]
}

/** 枠から届いた知らせ。height は、開き終えた時だけ付く。scroll は、送った位置（CSS の px） */
export type FrameReport = { height?: number; scroll: number }

/**
 * 枠から届いた知らせを読む。決めた形でない物は null。
 * 高さは、画面1つ分（viewHeight）より低い時は画面1つ分にし、上限より高い所は出さない。送った位置は 0 より小さくしない
 */
export function readFrameReport(data: unknown, viewHeight: number): FrameReport | null {
  if (typeof data !== 'object' || data === null) return null
  const { kind, height, scroll } = data as { kind?: unknown; height?: unknown; scroll?: unknown }
  if (kind !== FRAME_MESSAGE || typeof scroll !== 'number' || !Number.isFinite(scroll)) return null
  const report: FrameReport = { scroll: Math.max(0, scroll) }
  if (height !== undefined) {
    if (typeof height !== 'number' || !Number.isFinite(height)) return null
    report.height = Math.min(MAX_HTML_HEIGHT, Math.max(viewHeight, Math.ceil(height)))
  }
  return report
}

/**
 * 線と印の層を、どれだけ動かすか（画面の上の px）。中身を scroll だけ送り、scale で縮めて出している時。
 * 枠の中の中身は、上へ scroll × scale だけ動いて見えるので、層も同じだけ上へ動かす
 */
export function layerShift(scroll: number, scale: number): number {
  return -scroll * scale
}

/** 枠に、この位置まで中身を送るように言う知らせ */
export function scrollOrder(scroll: number): { kind: string; scrollTo: number } {
  return { kind: FRAME_MESSAGE, scrollTo: scroll }
}
