// 選んだ zip か .kt から、動かすのに要る物（Kotlin のコード、画像、strings.xml）を集める（決まり「Kotlin の取り込み」）。

import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { KOTLIN_IMAGE_TYPES, kotlinRole } from '../../shared/kotlin.ts'
import { TooLarge, type ZipEntry, listZip } from './zip.ts'

/** まとめた HTML に入れる中身 */
export type KotlinProject = {
  sources: { name: string; text: string }[]
  /** 画像と、assets フォルダの文字のファイル。名前（小文字）ごと */
  assets: Record<string, { url: string } | { text: string }>
  strings: Record<string, string>
}

/** 取り出す中身の合計の上限。まとめた HTML は版になるので、版の上限と同じ */
const MAX_TOTAL = MAX_FILE_BYTES

/** プロジェクトの中の物1つ。path は、プロジェクトのいちばん上のフォルダからの場所。read は、left バイトまで中身を読む */
export type ProjectFile = { path: string; read: (left: number) => Promise<Uint8Array> }

export async function readProject(fileName: string, bytes: Uint8Array<ArrayBuffer>): Promise<KotlinProject> {
  if (/\.kt$/i.test(fileName)) return { sources: [{ name: fileName, text: decode(bytes) }], assets: {}, strings: {} }
  const entries = listZip(bytes)
  const root = commonRoot(entries)
  // zip のいちばん上のフォルダ（プロジェクトの名前）が、たまたま test などでも、読めるようにする
  return collectProject(entries.map((entry) => ({ path: entry.name.slice(root.length), read: (left) => entry.read(left) })))
}

/** 名前と中身の一覧から、動かすのに要る物を集める（zip の中身と、GitHub のフォルダの中身で、同じ決まり） */
export async function collectProject(files: ProjectFile[]): Promise<KotlinProject> {
  const project: KotlinProject = { sources: [], assets: {}, strings: {} }
  const wanted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))

  let left = MAX_TOTAL
  const read = async (file: ProjectFile) => {
    const data = await file.read(left)
    left -= data.length
    if (left < 0) throw new TooLarge()
    return data
  }
  /** 言葉ごとの strings.xml は先に読み、既定（res/values/）を後に読んで、勝たせる */
  const stringFiles: { file: ProjectFile; isDefault: boolean }[] = []

  for (const file of wanted) {
    const role = kotlinRole(file.path)
    const lower = file.path.toLowerCase()
    const base = lower.slice(lower.lastIndexOf('/') + 1)
    if (role === 'source') {
      project.sources.push({ name: file.path, text: decode(await read(file)) })
    } else if (role === 'image') {
      const extension = base.slice(base.lastIndexOf('.') + 1)
      const asset = { url: `data:${KOTLIN_IMAGE_TYPES[extension]};base64,${base64(await read(file))}` }
      // painterResource(R.drawable.cat) は拡張子の無い名前、AsyncImage などは場所でも引く
      project.assets[base.slice(0, base.lastIndexOf('.'))] = asset
      project.assets[base] = asset
    } else if (role === 'strings') {
      stringFiles.push({ file, isDefault: /(^|\/)res\/values\/strings\.xml$/.test(lower) })
    } else if (role === 'text') {
      project.assets[base] = { text: decode(await read(file)) }
    }
  }
  stringFiles.sort((a, b) => Number(a.isDefault) - Number(b.isDefault))
  for (const { file } of stringFiles) Object.assign(project.strings, parseStrings(decode(await read(file))))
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
