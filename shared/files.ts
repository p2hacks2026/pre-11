// 画面（src/）と Worker（worker/）の両方で使う、ファイルの決まり。

// 選べるファイルの大きさの上限。仕様書「使う物・条件」: Cloudflare に置く時は 75MB
export const MAX_FILE_BYTES = 75 * 1024 * 1024

// 画像として選べる種類
export const IMAGE_TYPES = ['image/png', 'image/jpeg']
