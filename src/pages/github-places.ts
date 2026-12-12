import { type HtmlWidth, IMAGE_HEAD_BYTES, IMAGE_TYPES, imageTypeOf } from '../../shared/files.ts'
import { type GithubSource, isKotlinSource, sourceName } from '../../shared/github.ts'
import { buildWebApps } from '../api/builds.ts'
import { GithubError, type GithubReads, fetchGithubFile } from '../api/github.ts'
import { CreatePlaceError, createPlace } from '../api/places.ts'
import { githubKotlinToVersionFile } from '../kotlin/from-github.ts'
import { KotlinError } from '../kotlin/to-version.ts'
import { githubProcessingToVersionFile } from '../processing/from-github.ts'
import { ProcessingError } from '../processing/to-version.ts'
import { afterFailed, messages, refuseReason } from './new-place.ts'
import { buildFailureText } from './web-build.ts'

// GitHub から選んだファイルで、場を作る（決まり「場の作り方」の、いくつも選んだ時）。
// 先に全部を読み、どれか1つでも取り込めない時は、場を1つも作らない。全部読めたら、一覧の順に、つながった場を作る。

/** 読んだ画面1つ。kotlin は、Kotlin をまとめた HTML か（出る幅は、いつもスマホの幅。Processing の HTML は、幅を選べる）。build は、Web のアプリを組み立てた時の、頼んだ番号 */
export type GithubScreen = { source: GithubSource; file: File; kotlin: boolean; build?: string }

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
  // Processing のスケッチのフォルダも、今の中身を読んで、HTML 1つにまとめる（決まり「Processing の取り込み」）。動かせない時は、ProcessingError。出る幅は、HTML と同じに選べる
  if (source.processing) return { source, file: await githubProcessingToVersionFile(source, { signal }, reads), kotlin: false }
  if (isKotlinSource(source)) return { source, file: await githubKotlinToVersionFile(source, { signal }, reads), kotlin: true }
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
 * 選んだ物を、全部読む。Web のアプリは、先に全部を組み立てる（組み立てられない物がある時は、場は1つもできない）。
 * onBuilt は、組み立てが済んだ時。ほかの物は、その後に、順に読む（待っている間に、GitHub の側が変わっても、古い中身を送らないように）。
 * 1つだけ選んだ時は、失敗をそのまま投げる。
 * いくつも選んだ時は、どのファイルかが分かる文（ImportError）にする。ログインが切れた時と、GitHub が混んでいる時は、ファイルのせいではないので、そのまま
 */
export async function readGithubScreens(sources: GithubSource[], signal: AbortSignal, onBuilt?: () => void): Promise<GithubScreen[]> {
  const webApps = sources.filter((source) => source.webApp)
  const builds = new Map<GithubSource, GithubScreen>()
  if (webApps.length > 0) {
    try {
      for (const { source, file, buildId } of await buildWebApps(webApps, { signal })) builds.set(source, { source, file, kotlin: false, build: buildId })
    } catch (error) {
      if (signal.aborted) throw error
      // 組み立ての文は、1つだけ選んだ時も、頭に版の名前が付く
      throw new ImportError(buildFailureText(error, messages.failed))
    }
    onBuilt?.()
  }
  const screens: GithubScreen[] = []
  const reads: GithubReads = new Map()
  for (const source of sources) {
    const built = builds.get(source)
    if (built) {
      screens.push(built)
      continue
    }
    try {
      screens.push(await readScreen(source, signal, reads))
    } catch (error) {
      const reason = reasonOf(error)
      if (sources.length === 1 || signal.aborted || reason === 'not_logged_in' || reason === 'rate_limited' || reason === 'github_busy') throw error
      throw new ImportError(`${sourceName(source)}: ${error instanceof KotlinError || error instanceof ProcessingError ? error.message : afterFailed(reason).message}`)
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
  for (const [index, { source, file, kotlin, build }] of screens.entries()) {
    const joinTo: string | null = from ?? first
    try {
      const placeId = await createPlace(file, name, signal, kotlin ? 'phone' : htmlWidth, joinTo ? '' : discord, source, joinTo, build ?? null)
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
