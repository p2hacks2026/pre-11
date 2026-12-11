// /api/ の受け口で、いくつもの所が使う物。

// 名前は、20文字まで（仕様書の決まり「名前を入れる」）
export const MAX_NAME_LENGTH = 20

/** 断る時の返事。画面は、error の語を見て、出す文を決める */
export function refuse(status: number, error: string): Response {
  return Response.json({ error }, { status })
}

/** ヘッダーに入れた日本語（encodeURIComponent した物）を、元に戻す */
export function readHeader(request: Request, name: string): string {
  try {
    return decodeURIComponent(request.headers.get(name) ?? '').trim()
  } catch {
    return ''
  }
}

/** 長さが決まった流れにする（R2 は、長さが分からない流れを置けないため）。テスト（Node）には FixedLengthStream が無いので、そのまま */
export function withLength(stream: ReadableStream<Uint8Array>, length: number): ReadableStream {
  const Fixed = (globalThis as { FixedLengthStream?: typeof FixedLengthStream }).FixedLengthStream
  if (!Fixed) return stream
  const fixed = new Fixed(length)
  // 足りない・多すぎる時は、R2 に置く所で失敗する
  stream.pipeTo(fixed.writable).catch(() => {})
  return fixed.readable
}
