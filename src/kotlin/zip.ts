// zip の読み方（ブラウザだけで読む）。目次（central directory）を読み、中身は、要る物だけを後から取り出す。

export type ZipEntry = {
  /** zip の中の場所。区切りは / */
  name: string
  /** 中身を取り出す。limit より大きい時は、TooLarge を投げる */
  read: (limit: number) => Promise<Uint8Array<ArrayBuffer>>
}

/** zip として読めない */
export class BrokenZip extends Error {}

/** 取り出した中身が、上限より大きい */
export class TooLarge extends Error {}

const END_OF_DIRECTORY = 0x06054b50
const DIRECTORY_ENTRY = 0x02014b50

/** zip の中のファイルの一覧（フォルダは除く） */
export function listZip(bytes: Uint8Array<ArrayBuffer>): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  // 目次の終わりは、ファイルの終わりの近くにある（後ろに、最長 65535 バイトの注が付く）
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === END_OF_DIRECTORY) {
      end = i
      break
    }
  }
  if (end < 0) throw new BrokenZip()
  const count = view.getUint16(end + 10, true)
  const decoder = new TextDecoder()
  const entries: ZipEntry[] = []
  let at = view.getUint32(end + 16, true)
  for (let k = 0; k < count; k++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== DIRECTORY_ENTRY) throw new BrokenZip()
    const method = view.getUint16(at + 10, true)
    const packedSize = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const extraLength = view.getUint16(at + 30, true)
    const commentLength = view.getUint16(at + 32, true)
    const header = view.getUint32(at + 42, true)
    // Windows で作った zip は、区切りが \ のことがある
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)).replace(/\\/g, '/')
    at += 46 + nameLength + extraLength + commentLength
    if (name.endsWith('/')) continue
    entries.push({
      name,
      read: async (limit) => {
        if (header + 30 > bytes.length) throw new BrokenZip()
        const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true)
        if (start + packedSize > bytes.length) throw new BrokenZip()
        const packed = bytes.subarray(start, start + packedSize)
        if (method === 8) return inflate(packed, limit)
        if (method !== 0) throw new BrokenZip()
        if (packed.length > limit) throw new TooLarge()
        return packed.slice()
      },
    })
  }
  return entries
}

/** 圧縮（deflate）をほどく。ほどいた大きさが limit を超えたら、そこでやめる */
async function inflate(packed: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw new BrokenZip()
    })
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw new TooLarge()
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let filled = 0
  for (const chunk of chunks) {
    out.set(chunk, filled)
    filled += chunk.length
  }
  return out
}
