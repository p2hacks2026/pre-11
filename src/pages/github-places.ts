import { type HtmlWidth, IMAGE_HEAD_BYTES, IMAGE_TYPES, imageTypeOf } from '../../shared/files.ts'
import { type GithubSource, isKotlinPath, sourceName } from '../../shared/github.ts'
import { GithubError, type GithubReads, fetchGithubFile } from '../api/github.ts'
import { CreatePlaceError, createPlace } from '../api/places.ts'
import { githubKotlinToVersionFile } from '../kotlin/from-github.ts'
import { KotlinError } from '../kotlin/to-version.ts'
import { afterFailed, messages, refuseReason } from './new-place.ts'

// GitHub から選んだファイルで、場を作る（決まり「場の作り方」の、いくつも選んだ時）。
// 先に全部を読み、どれか1つでも取り込めない時は、場を1つも作らない。全部読めたら、一覧の順に、つながった場を作る。

/** 読んだ画面1つ。kotlin は、まとめた HTML か（出る幅は、いつもスマホの幅） */
export type GithubScreen = { source: GithubSource; file: File; kotlin: boolean }

/** いくつも選んだうちの1つが取り込めず、場が1つもできていない時。message は、画面に出す「◯◯: 」＋理由の文 */
export class ImportError extends Error {}

/** 場をいくつか作った後で、作れなかった時。rest は、まだ作っていない物。joinTo は、できた場とつながる元の場。first は、1つ目のファイルの場 */
export class PartialError extends Error {
  readonly rest: GithubSource[]
  readonly joinTo: string
  readonly first: string
  constructor(message: string, rest: GithubSource[], joinTo: string, first: string) {
    super(message)
    this.rest = rest
    this.joinTo = joinTo
    this.first = first
  }
}

const reasonOf = (error: unknown) => (error instanceof CreatePlaceError || error instanceof GithubError ? error.reason : '')

/** GitHub のファイルの今の中身を読み、版にできる事を確かめる（Worker が断る物は、場を作り始める前に、ここで断る） */
async function readScreen(source: GithubSource, signal: AbortSignal, reads: GithubReads): Promise<GithubScreen> {
  // Kotlin は、今の中身を読んで、HTML 1つにまとめる（決まり「Kotlin の取り込み」）。動かせない時は、KotlinError
  if (isKotlinPath(source.path)) return { source, file: await githubKotlinToVersionFile(source, { signal }, reads), kotlin: true }
  const file = await fetchGithubFile(source, signal, reads)
  const refused = refuseReason(file)
  if (refused) throw new CreatePlaceError(refused === messages.tooLarge ? 'too_large' : 'unsupported_type')
  if (file.size === 0) throw new CreatePlaceError('failed')
  // 名前だけ画像で、中身が違う物
  if (IMAGE_TYPES.includes(file.type) && imageTypeOf(new Uint8Array(await file.slice(0, IMAGE_HEAD_BYTES).arrayBuffer())) !== file.type) {
    throw new CreatePlaceError('unsupported_type')
  }
  return { source, file, kotlin: false }
}

/**
 * 選んだ物を、順に全部読む。1つだけ選んだ時は、失敗をそのまま投げる。
 * いくつも選んだ時は、どのファイルかが分かる文（ImportError）にする。ログインが切れた時と、GitHub が混んでいる時は、ファイルのせいではないので、そのまま
 */
export async function readGithubScreens(sources: GithubSource[], signal: AbortSignal): Promise<GithubScreen[]> {
  const screens: GithubScreen[] = []
  const reads: GithubReads = new Map()
  for (const source of sources) {
    try {
      screens.push(await readScreen(source, signal, reads))
    } catch (error) {
      const reason = reasonOf(error)
      if (sources.length === 1 || signal.aborted || reason === 'not_logged_in' || reason === 'rate_limited' || reason === 'github_busy') throw error
      throw new ImportError(`${sourceName(source)}: ${error instanceof KotlinError ? error.message : afterFailed(reason).message}`)
    }
  }
  return screens
}

type Options = {
  name: string
  /** 選んだ HTML の幅 */
  htmlWidth: HtmlWidth
  /** Discord の知らせ先 */
  discord: string
  /** レビューの場の「＋」から来た時の、元の場。来ていない時は null */
  from: string | null
  signal: AbortSignal
}

/**
 * 読んだ画面ごとに場を作り、全部をつなげる。タブは、渡した順（作った順）。1つ目の画面の場の番号を返す。
 * 「＋」から来た時は、全部を元の場につなげる。そうでない時は、1つ目の場に、残りをつなげる（知らせ先は、1つ目の場のものを使う）
 */
export async function createGithubPlaces(screens: GithubScreen[], { name, htmlWidth, discord, from, signal }: Options): Promise<string> {
  let first: string | null = null
  for (const [index, { source, file, kotlin }] of screens.entries()) {
    const joinTo: string | null = from ?? first
    try {
      const placeId = await createPlace(file, name, signal, kotlin ? 'phone' : htmlWidth, joinTo ? '' : discord, source, joinTo)
      first ??= placeId
    } catch (error) {
      if (signal.aborted) throw error
      const reason = reasonOf(error)
      const message = `${sourceName(source)}: ${afterFailed(reason).message}`
      if (!first) {
        // 1つ目で失敗した時は、何もできていない。ログイン、GitHub の混雑、知らせ先は、ファイルのせいではないので、そのまま
        if (screens.length === 1 || reason === 'not_logged_in' || reason === 'rate_limited' || reason === 'github_busy' || reason === 'bad_discord') throw error
        throw new ImportError(message)
      }
      const rest = screens.slice(index).map((screen) => screen.source)
      throw new PartialError(message, rest, from ?? first, first)
    }
  }
  if (!first) throw new CreatePlaceError('failed')
  return first
}
