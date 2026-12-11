// R2 に置いた zip（GitHub Actions の成果物）から、ファイルを1つ取り出す。全部は溜めずに、要る所だけを読む。
// 成果物は、知らない人のコードが動いた job が作る物なので、書いてある大きさや場所は信じ切らない。

const END = 0x06054b50
const ENTRY = 0x02014b50
const LOCAL = 0x04034b50
/** 目次の大きさの上限（成果物のファイルは1つだけ） */
const MAX_DIRECTORY_BYTES = 64 * 1024

async function readRange(files: R2Bucket, key: string, offset: number, length: number): Promise<Uint8Array | null> {
  const object = await files.get(key, { range: { offset, length } })
  return object ? new Uint8Array(await object.arrayBuffer()) : null
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

/** 流れが、書いてあった大きさと違う時は、失敗にする */
function exactly(size: number): TransformStream<Uint8Array, Uint8Array> {
  let seen = 0
  return new TransformStream({
    transform(chunk, controller) {
      seen += chunk.byteLength
      if (seen > size) controller.error(new Error('zip の大きさが違う'))
      else controller.enqueue(chunk)
    },
    flush(controller) {
      if (seen !== size) controller.error(new Error('zip の大きさが違う'))
    },
  })
}

/**
 * zip（key に置いた、total バイト）の中の、name のファイル。無い時と、読めない形の時は null。
 * size は、開いた後の大きさ。大きすぎる物は、呼ぶ側が size を見て、stream を読まずにやめる
 */
export async function unzipEntry(files: R2Bucket, key: string, total: number, name: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number } | null> {
  const tailLength = Math.min(total, 22 + 0xffff)
  if (tailLength < 22) return null
  const tail = await readRange(files, key, total - tailLength, tailLength)
  if (!tail) return null
  const end = viewOf(tail)
  let at = tail.byteLength - 22
  while (at >= 0 && end.getUint32(at, true) !== END) at--
  if (at < 0) return null
  const directorySize = end.getUint32(at + 12, true)
  const directoryOffset = end.getUint32(at + 16, true)
  if (directorySize < 46 || directorySize > MAX_DIRECTORY_BYTES || directoryOffset + directorySize > total) return null

  const directory = await readRange(files, key, directoryOffset, directorySize)
  if (!directory) return null
  const view = viewOf(directory)
  for (let entry = 0; entry + 46 <= directory.byteLength && view.getUint32(entry, true) === ENTRY; ) {
    const nameLength = view.getUint16(entry + 28, true)
    const next = entry + 46 + nameLength + view.getUint16(entry + 30, true) + view.getUint16(entry + 32, true)
    if (new TextDecoder().decode(directory.subarray(entry + 46, entry + 46 + nameLength)) !== name) {
      entry = next
      continue
    }
    const method = view.getUint16(entry + 10, true)
    const packed = view.getUint32(entry + 20, true)
    const size = view.getUint32(entry + 24, true)
    const local = view.getUint32(entry + 42, true)
    const header = await readRange(files, key, local, 30)
    if (!header || header.byteLength < 30 || viewOf(header).getUint32(0, true) !== LOCAL) return null
    const start = local + 30 + viewOf(header).getUint16(26, true) + viewOf(header).getUint16(28, true)
    if ((method !== 0 && method !== 8) || packed < 1 || start + packed > total) return null
    const object = await files.get(key, { range: { offset: start, length: packed } })
    if (!object) return null
    const body = object.body as ReadableStream<Uint8Array>
    const opened = method === 8 ? body.pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>) : body
    return { stream: opened.pipeThrough(exactly(size)), size }
  }
  return null
}
