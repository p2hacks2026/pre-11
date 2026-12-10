// 試験用の zip を作る（目次と中身だけ。検査の値（CRC）は、読む側が見ないので 0）

async function deflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** 長さ size の見出し。fields は [位置, バイト数（2 か 4）, 値] */
function head(size: number, fields: [number, 2 | 4, number][]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  for (const [at, width, value] of fields) {
    if (width === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
  }
  return bytes
}

export async function makeZip(files: Record<string, string>): Promise<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder()
  const locals: Uint8Array<ArrayBuffer>[] = []
  const entries: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = encoder.encode(name)
    const data = await deflate(encoder.encode(text))
    locals.push(head(30, [[0, 4, 0x04034b50], [8, 2, 8], [18, 4, data.length], [26, 2, nameBytes.length]]), nameBytes, data)
    entries.push(head(46, [[0, 4, 0x02014b50], [10, 2, 8], [20, 4, data.length], [28, 2, nameBytes.length], [42, 4, offset]]), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const directory = entries.reduce((sum, part) => sum + part.length, 0)
  const end = head(22, [[0, 4, 0x06054b50], [10, 2, Object.keys(files).length], [12, 4, directory], [16, 4, offset]])
  return new Uint8Array(await new Blob([...locals, ...entries, end]).arrayBuffer())
}
