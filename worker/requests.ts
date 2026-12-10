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
