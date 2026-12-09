// 画面（src/）と Worker（worker/）の両方で使う、ファイルの決まり。

// 選べるファイルの大きさの上限。仕様書「使う物・条件」: Cloudflare に置く時は 75MB
export const MAX_FILE_BYTES = 75 * 1024 * 1024

// 画像として選べる種類
export const IMAGE_TYPES = ['image/png', 'image/jpeg']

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
