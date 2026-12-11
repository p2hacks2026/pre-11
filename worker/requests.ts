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

/** IPv6 は、1つの回線が /64 の中のアドレスをいくつでも使えるので、頭の 64 ビットでまとめる */
function network(ip: string): string {
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const all = tail === undefined ? left : [...left, ...Array<string>(Math.max(8 - left.length - right.length, 0)).fill('0'), ...right]
  return all.slice(0, 4).map((part) => Number.parseInt(part, 16).toString(16)).join(':')
}

/** 頼んだ端末の印。IP そのものは残さない（鍵を混ぜるので、印から IP を当てられない） */
export async function deviceMark(request: Request, token: string): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${token}:${network(ip)}`))
  return [...new Uint8Array(digest)].slice(0, 16).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
