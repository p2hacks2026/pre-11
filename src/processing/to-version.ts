// 選んだ .pde か zip（GitHub のフォルダの時は、その中の物）を、版にするファイル（HTML 1つ）に変える（決まり「Processing の取り込み」）。
// 場を作る時と、解決で修正後の画面を選ぶ時に、同じ関数を使う。
// できた HTML は、HTML の版として送る。出る幅は、HTML と同じに、選べる。

import { HTML_TYPE, MAX_FILE_BYTES } from '../../shared/files.ts'
import { BrokenZip, TooLarge, type ZipEntry, listZip } from '../kotlin/zip.ts'
import { type StartResult, checkStart } from './check-start.ts'

export const processingMessages = {
  noSource: 'Processing のファイル（.pde）が、見つかりません',
  cannotRun: (detail: string) => `この Processing は、動かせませんでした（${detail}）`,
  tooLarge: 'ファイルが大きすぎます',
}

/** 版にできない。message は、画面にそのまま出す文 */
export class ProcessingError extends Error {}

/** .pde のファイルか */
export function isProcessingFileName(name: string): boolean {
  return /\.pde$/i.test(name)
}

/** 「Processing を選ぶ」で選べる名前か（.pde のファイル1つか、zip のファイル1つ） */
export function isProcessingChoiceName(name: string): boolean {
  return /\.(pde|zip)$/i.test(name)
}

/** 集めた物。code は、スケッチのコード（名前の順につないだ物）。images は、data フォルダからの場所ごとの、画像の中身 */
export type Sketch = { code: string; images: { name: string; bytes: Uint8Array }[] }

/** check は、最初の絵が出るかの確かめ方（試験で差し替える） */
export type ProcessingOptions = { signal?: AbortSignal; check?: (html: Blob, signal?: AbortSignal) => Promise<StartResult> }

const IMAGE_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' }

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Mac の zip の付け足し（__MACOSX/）は、読まない */
const isJunk = (path: string) => /(^|\/)__macosx\//i.test(path) || /(^|\/)\._/.test(path)

/** 場所の、フォルダの部分（末尾の / まで。無ければ空） */
const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)

const depthOf = (folder: string) => folder.split('/').length - 1

/**
 * zip の中の、スケッチのフォルダ（末尾の / まで）。.pde があるフォルダのうち、いちばん浅い物。
 * 同じ深さにいくつもある時は、場所の名前の順で最初の物。.pde が1つも無い時は null
 */
export function sketchFolderOf(paths: string[]): string | null {
  const folders = [...new Set(paths.filter((path) => !isJunk(path) && isProcessingFileName(path)).map(folderOf))]
  folders.sort((a, b) => depthOf(a) - depthOf(b) || byName(a, b))
  return folders[0] ?? null
}

/** 名前と中身の一覧から、スケッチのフォルダを決めて、コードと画像を集める（zip を選んだ時と、GitHub のフォルダを選んだ時で、同じ決まり） */
export async function collectSketch(files: { path: string; read: (left: number) => Promise<Uint8Array> }[], fixedFolder?: string): Promise<Sketch | null> {
  const folder = fixedFolder ?? sketchFolderOf(files.map((file) => file.path))
  if (folder === null || !files.some((file) => file.path.startsWith(folder) && isProcessingFileName(file.path) && !file.path.slice(folder.length).includes('/'))) return null
  const mine = files.filter((file) => file.path.startsWith(folder) && !isJunk(file.path))
  let left = MAX_FILE_BYTES
  const read = async (file: { read: (left: number) => Promise<Uint8Array> }) => {
    const bytes = await file.read(left)
    left -= bytes.length
    if (left < 0) throw new TooLarge()
    return bytes
  }
  const sources = mine.filter((file) => isProcessingFileName(file.path) && !file.path.slice(folder.length).includes('/')).sort((a, b) => byName(a.path, b.path))
  const code: string[] = []
  for (const file of sources) code.push(decode(await read(file)))
  const images: Sketch['images'] = []
  const wanted = mine.filter((file) => /^data\//.test(file.path.slice(folder.length)) && isImageName(file.path)).sort((a, b) => byName(a.path, b.path))
  for (const file of wanted) images.push({ name: file.path.slice(folder.length + 'data/'.length), bytes: await read(file) })
  return { code: code.join('\n'), images }
}

function isImageName(path: string): boolean {
  return Object.hasOwn(IMAGE_TYPES, path.slice(path.lastIndexOf('.') + 1).toLowerCase())
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes).replace(/^﻿/, '').replace(/\r\n?/g, '\n')
}

function base64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** 注釈と文字列（と、文字 '…'）の中を、空白に直す（長さと改行は、そのまま） */
export function stripCommentsAndStrings(code: string): string {
  let out = ''
  let i = 0
  const blank = (text: string) => text.replace(/[^\n]/g, ' ')
  while (i < code.length) {
    const rest = code.slice(i)
    let end = 0
    if (rest.startsWith('//')) end = rest.indexOf('\n') < 0 ? rest.length : rest.indexOf('\n')
    else if (rest.startsWith('/*')) end = rest.indexOf('*/', 2) < 0 ? rest.length : rest.indexOf('*/', 2) + 2
    else if (rest[0] === '"' || rest[0] === "'") {
      const quote = rest[0]
      let k = 1
      while (k < rest.length && rest[k] !== quote && rest[k] !== '\n') k += rest[k] === '\\' ? 2 : 1
      end = Math.min(k + 1, rest.length)
    }
    if (end > 0) {
      out += blank(rest.slice(0, end))
      i += end
    } else {
      out += rest[0]
      i++
    }
  }
  return out
}

/** 仕組みが動かせない書き方（P3D、OPENGL、import、settings()）の、コードの中（注釈と文字列の外）で、いちばん先にある物。無い時は null */
export function findUnsupported(code: string): string | null {
  const found = /\b(P3D|OPENGL|import)\b|\b(settings)\s*\(/.exec(stripCommentsAndStrings(code))
  if (!found) return null
  return found[2] ? 'settings()' : found[1]
}

/**
 * .pde か zip のファイルから、版にする HTML を作る。名前は、選んだファイルの名前のまま。
 * 版にできない時は、ProcessingError を投げる
 */
export async function processingToVersionFile(file: File, options: ProcessingOptions = {}): Promise<File> {
  if (file.size > MAX_FILE_BYTES) throw new ProcessingError(processingMessages.tooLarge)
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (isProcessingFileName(file.name)) return sketchToVersionFile({ code: decode(bytes), images: [] }, file.name, options)
  let entries: ZipEntry[]
  try {
    entries = listZip(bytes)
  } catch (error) {
    if (error instanceof BrokenZip) throw new ProcessingError(processingMessages.cannotRun(`${file.name} を zip として読めません`))
    throw error
  }
  const sketch = await collectSketch(entries.map((entry) => ({ path: entry.name, read: (left) => entry.read(left) }))).catch((error: unknown) => {
    if (error instanceof TooLarge) throw new ProcessingError(processingMessages.tooLarge)
    if (error instanceof BrokenZip) throw new ProcessingError(processingMessages.cannotRun(`${file.name} を zip として読めません`))
    throw error
  })
  return sketchToVersionFile(sketch, file.name, options)
}

/**
 * スケッチのフォルダの中身から、版にする HTML を作る（GitHub から取り込む時）。name は、版の名前。
 * path は、スケッチのフォルダからの場所。直下の .pde と、data フォルダの下の画像だけを使う
 */
export async function processingFilesToVersionFile(name: string, files: { path: string; bytes: Uint8Array }[], options: ProcessingOptions = {}): Promise<File> {
  const sketch = await collectSketch(files.map(({ path, bytes }) => ({ path: `sketch/${path}`, read: async () => bytes })), 'sketch/').catch((error: unknown) => {
    if (error instanceof TooLarge) throw new ProcessingError(processingMessages.tooLarge)
    throw error
  })
  return sketchToVersionFile(sketch, name, options)
}

/** zip の中に、.kt が1つも無く、.pde がある（「ファイルから選ぶ」で、zip を Processing として読むか見分ける）。zip として読めない時は false */
export async function zipIsProcessing(file: File): Promise<boolean> {
  // 大きすぎる物は、読まずに false（この後の変換が、「ファイルが大きすぎます」と出す）
  if (file.size > MAX_FILE_BYTES) return false
  try {
    const names = listZip(new Uint8Array(await file.arrayBuffer())).map((entry) => entry.name).filter((name) => !isJunk(name))
    return !names.some((name) => /\.kt$/i.test(name)) && names.some(isProcessingFileName)
  } catch {
    return false
  }
}

async function sketchToVersionFile(sketch: Sketch | null, name: string, { signal, check = checkStart }: ProcessingOptions): Promise<File> {
  if (!sketch) throw new ProcessingError(processingMessages.noSource)
  const unsupported = findUnsupported(sketch.code)
  if (unsupported) throw new ProcessingError(processingMessages.cannotRun(`${unsupported} は、動かせません`))
  const images: Record<string, string> = {}
  for (const { name: imageName, bytes } of sketch.images) {
    images[imageName] = `data:${IMAGE_TYPES[imageName.slice(imageName.lastIndexOf('.') + 1).toLowerCase()]};base64,${base64(bytes)}`
  }
  // 動かす仕組み（大きい文字）は、Processing を選んだ時だけ読み込む
  const { buildProcessingHtml } = await import('./build-html.ts')
  const html = new File([buildProcessingHtml({ code: sketch.code, images }, name)], name, { type: HTML_TYPE })
  if (html.size > MAX_FILE_BYTES) throw new ProcessingError(processingMessages.tooLarge)
  const result = await check(html, signal)
  if (!result.ok) throw new ProcessingError(processingMessages.cannotRun(result.detail))
  return html
}
