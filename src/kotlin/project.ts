// 選んだ zip か .kt から、動かすのに要る物（Kotlin のコード、画像、strings.xml）を集める（決まり「Kotlin の取り込み」）。

import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { TooLarge, type ZipEntry, listZip } from './zip.ts'

/** まとめた HTML に入れる中身 */
export type KotlinProject = {
  sources: { name: string; text: string }[]
  /** 画像と、assets フォルダの文字のファイル。名前（小文字）ごと */
  assets: Record<string, { url: string } | { text: string }>
  strings: Record<string, string>
}

const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
}
const TEXT_EXTENSIONS = new Set(['txt', 'json', 'csv', 'tsv', 'md', 'xml', 'yaml', 'yml'])

/** 読まないフォルダ。build・test・androidTest は決まりのとおり。ほかは、道具が作る物と、Mac の zip に付く物 */
const SKIPPED = /(^|\/)(build|test|androidtest|\.gradle|\.idea|__macosx)\//i

/** java/ や kotlin/ より下の build や test は、パッケージの名前なので、読む */
function isSkipped(path: string): boolean {
  const packages = /(^|\/)(java|kotlin)\//i.exec(path)
  return SKIPPED.test(packages ? path.slice(0, packages.index + packages[0].length) : path)
}

/** 取り出す中身の合計の上限。まとめた HTML は版になるので、版の上限と同じ */
const MAX_TOTAL = MAX_FILE_BYTES

export async function readProject(fileName: string, bytes: Uint8Array<ArrayBuffer>): Promise<KotlinProject> {
  const project: KotlinProject = { sources: [], assets: {}, strings: {} }
  if (/\.kt$/i.test(fileName)) {
    project.sources.push({ name: fileName, text: decode(bytes) })
    return project
  }
  const entries = listZip(bytes)
  const root = commonRoot(entries)
  const wanted = entries
    // zip のいちばん上のフォルダ（プロジェクトの名前）が、たまたま test などでも、読めるようにする
    .map((entry) => ({ entry, path: entry.name.slice(root.length) }))
    .filter(({ path }) => !isSkipped(path) && !/(^|\/)\._/.test(path))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))

  let left = MAX_TOTAL
  const read = async (entry: ZipEntry) => {
    const data = await entry.read(left)
    left -= data.length
    if (left < 0) throw new TooLarge()
    return data
  }
  /** 言葉ごとの strings.xml は先に読み、既定（res/values/）を後に読んで、勝たせる */
  const stringFiles: { entry: ZipEntry; isDefault: boolean }[] = []

  for (const { entry, path } of wanted) {
    const lower = path.toLowerCase()
    const base = lower.slice(lower.lastIndexOf('/') + 1)
    const extension = base.includes('.') ? base.slice(base.lastIndexOf('.') + 1) : ''
    if (extension === 'kt') {
      project.sources.push({ name: path, text: decode(await read(entry)) })
    } else if (Object.hasOwn(IMAGE_TYPES, extension)) {
      const asset = { url: `data:${IMAGE_TYPES[extension]};base64,${base64(await read(entry))}` }
      // painterResource(R.drawable.cat) は拡張子の無い名前、AsyncImage などは場所でも引く
      project.assets[base.slice(0, base.lastIndexOf('.'))] = asset
      project.assets[base] = asset
    } else if (/(^|\/)res\/values[^/]*\/strings\.xml$/.test(lower)) {
      stringFiles.push({ entry, isDefault: /(^|\/)res\/values\/strings\.xml$/.test(lower) })
    } else if (/(^|\/)assets\//.test(lower) && TEXT_EXTENSIONS.has(extension)) {
      project.assets[base] = { text: decode(await read(entry)) }
    }
  }
  stringFiles.sort((a, b) => Number(a.isDefault) - Number(b.isDefault))
  for (const { entry } of stringFiles) Object.assign(project.strings, parseStrings(decode(await read(entry))))
  return project
}

/** zip の中の全部が、同じ1つのフォルダに入っている時の、そのフォルダ（末尾の / まで）。そうでない時は空 */
function commonRoot(entries: ZipEntry[]): string {
  const names = entries.map((entry) => entry.name).filter((name) => !/^__macosx\//i.test(name))
  const first = names[0]
  if (!first?.includes('/')) return ''
  const root = first.slice(0, first.indexOf('/') + 1)
  return names.every((name) => name.startsWith(root)) ? root : ''
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes).replace(/\r\n/g, '\n')
}

function base64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** strings.xml の <string name="…">…</string> を読む */
export function parseStrings(xml: string): Record<string, string> {
  const strings: Record<string, string> = {}
  const body = xml.replace(/<!--[\s\S]*?-->/g, '')
  for (const match of body.matchAll(/<string\s+name="([^"]+)"[^>]*?(?:\/>|>([\s\S]*?)<\/string>)/g)) {
    const raw = (match[2] ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim()
    const unquoted = raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw
    strings[match[1]] = unquoted
      .replace(/\\(['"@?\\n t])/g, (_, c: string) => (c === 'n' ? '\n' : c === 't' ? '\t' : c))
      .replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (all, name: string) => {
        if (name.startsWith('#')) {
          const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
          return code <= 0x10ffff ? String.fromCodePoint(code) : all
        }
        return ENTITIES[name] ?? all
      })
  }
  return strings
}
