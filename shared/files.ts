// 画面（src/）と Worker（worker/）の両方で使う、ファイルの決まり。

// 選べるファイルの大きさの上限。仕様書「使う物・条件」: Cloudflare に置く時は 75MB
export const MAX_FILE_BYTES = 75 * 1024 * 1024

// 画像として選べる種類
export const IMAGE_TYPES = ['image/png', 'image/jpeg']

// HTML として選べる種類（決まり「HTML の置き方」）。HTML のファイル1つだけ
export const HTML_TYPE = 'text/html'

/** HTML の出る幅。場を作る時に「スマホの幅」か「PC の幅」から選ぶ */
export type HtmlWidth = 'phone' | 'pc'

/**
 * HTML を出す時の、画面の大きさ（CSS の px）。HTML は、この大きさのまま描き、端末の画面に収まるように縮めて出す。
 * そのため、どの端末で開いても、文字の折り返しの位置が同じになる。
 * 開いてすぐの状態の画面に描き込むので、高さも、端末の画面1つ分にする。
 */
export const HTML_SIZES: Record<HtmlWidth, { width: number; height: number }> = {
  phone: { width: 375, height: 812 },
  pc: { width: 1280, height: 800 },
}

/** 選んだファイルの種類。ブラウザが種類を付けなかった .html と .htm は、HTML として扱う */
export function fileTypeOf(file: { type: string; name?: string }): string {
  if (file.type) return file.type
  return /\.html?$/i.test(file.name ?? '') ? HTML_TYPE : ''
}

/** HTML の頭から、文字コードの書き込みを探す長さ（HTML の決まりでも、頭の 1024 バイトの中に書く） */
export const HTML_HEAD_BYTES = 1024

/**
 * HTML を出す時の種類。文字コードを書いてある HTML（Shift_JIS など）は、その書き込みに従う。
 * 書いていない HTML は、UTF-8 として読む（文字化けしないように）
 */
export function htmlContentType(head: Uint8Array): string {
  const text = new TextDecoder('windows-1252').decode(head.subarray(0, HTML_HEAD_BYTES))
  const declared = /<meta\b[^>]*charset/i.test(text) || head[0] === 0xef || head[0] === 0xfe || head[0] === 0xff
  return declared ? HTML_TYPE : `${HTML_TYPE}; charset=utf-8`
}

/** 送られた幅の語が、決めた物か */
export function isHtmlWidth(value: string): value is HtmlWidth {
  return value === 'phone' || value === 'pc'
}

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const JPEG_HEAD = [0xff, 0xd8, 0xff]

/** 中身を見分けるのに要る、先頭のバイト数 */
export const IMAGE_HEAD_BYTES = PNG_HEAD.length

/** ファイルの先頭の並びから、画像の種類を見分ける。PNG でも JPEG でもなければ null */
export function imageTypeOf(head: Uint8Array): string | null {
  const startsWith = (bytes: number[]) => bytes.every((byte, index) => head[index] === byte)
  if (startsWith(PNG_HEAD)) return 'image/png'
  if (startsWith(JPEG_HEAD)) return 'image/jpeg'
  return null
}
