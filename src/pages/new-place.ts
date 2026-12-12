import { isDiscordWebhook } from '../../shared/discord.ts'
import { HTML_TYPE, type HtmlWidth, IMAGE_TYPES, MAX_FILE_BYTES, fileTypeOf, isHtmlWidth } from '../../shared/files.ts'
import { type GithubSource, fileTypeOfPath, isGithubSource, sourceName } from '../../shared/github.ts'
import { isKotlinFileName } from '../kotlin/to-version.ts'
import { isProcessingChoiceName } from '../processing/to-version.ts'

// 画面「新しく始める」で出す文と、「選んだ時」「押した時」に何をするかの判断（決まり「場の作り方」）。
// 判断は、画面の部品（NewPage.tsx）の外に置く。計算だけなので、テストで確かめられる。

export const messages = {
  nothingChosen: '画像か HTML を選んでください',
  // 新しく始める画面は、Kotlin と Processing も選べる。「直した画面を足す」（review-versions.ts）は、上の文のまま
  nothingChosenNew: '画像か HTML か Kotlin か Processing を選んでください',
  tooLarge: 'ファイルが大きすぎます',
  failed: '場を作れませんでした',
  badDiscord: 'Discord の知らせ先は、Discord の Webhook の URL（https://discord.com/api/webhooks/… の形）を入れてください',
  // GitHub から取り込む時（決まり「ファイルを選ぶ」）
  githubLogin: 'GitHub でログインしてください',
  githubNotFound: 'ファイルが見つかりません',
  // 仕様書に文が無いので、仮の文（GitHub の回数の上限）
  githubBusy: 'GitHub が混んでいます。しばらくしてから、もう一度押してください',
  // ログインしないで GitHub を読める回数を超えた時（決まり「URL で開く」）
  githubRateLimited: 'GitHub が混んでいます。ログインすると読めます',
  githubChanged: 'GitHub の側でファイルが変わりました。もう一度、場を作ってください',
}

type ChosenFile = { size: number; type: string; name?: string }

/** 選んだファイルを、受け取れるか。受け取れない時は、出す文を返す。受け取れる時は null */
export function refuseReason(file: ChosenFile | null): string | null {
  if (!file) return messages.nothingChosen
  if (file.size > MAX_FILE_BYTES) return messages.tooLarge
  // 選べるのは、画像（PNG、JPEG）か、HTML のファイル1つ
  const type = fileTypeOf(file)
  if (!IMAGE_TYPES.includes(type) && type !== HTML_TYPE) return messages.nothingChosen
  return null
}

/** 新しく始める画面での、画像か HTML の確かめ。受け取れる物は refuseReason と同じで、断る文に Kotlin が入る */
export function refuseNewReason(file: ChosenFile | null): string | null {
  const reason = refuseReason(file)
  return reason === messages.nothingChosen ? messages.nothingChosenNew : reason
}

/** 「Kotlin を選ぶ」で選んだファイル（zip か .kt）を、受け取れるか。中身は、「場を作る」を押した時に確かめる（決まり「Kotlin の取り込み」） */
export function refuseKotlinReason(file: ChosenFile | null): string | null {
  if (!file || !isKotlinFileName(file.name ?? '')) return messages.nothingChosenNew
  if (file.size > MAX_FILE_BYTES) return messages.tooLarge
  return null
}

/** 「Processing を選ぶ」で選んだファイル（.pde か zip）を、受け取れるか。中身は、「場を作る」を押した時に確かめる（決まり「Processing の取り込み」） */
export function refuseProcessingReason(file: ChosenFile | null): string | null {
  if (!file || !isProcessingChoiceName(file.name ?? '')) return messages.nothingChosenNew
  if (file.size > MAX_FILE_BYTES) return messages.tooLarge
  return null
}

/**
 * ファイルを選んだ時。選んだ物として覚えるファイルと、出す文を返す。
 * 受け取れないファイルは、選んだ物にしない（上限より大きい時は、「ファイルが大きすぎます」と出る）
 */
export function afterChoose<F extends ChosenFile>(chosen: F, refuse = refuseNewReason): { file: F | null; message: string } {
  const reason = refuse(chosen)
  return { file: reason ? null : chosen, message: reason ?? '' }
}

/** 「場を作る」を押した時に、次にする事 */
export type CreateStep<F> =
  /** 文を出して、この画面に残る */
  | { do: 'show'; message: string }
  /** 別の画面へ移る */
  | { do: 'go'; to: string }
  /** ファイルを送って、場を作る */
  | { do: 'send'; file: F; name: string }

/** 「場を作る」を押した時。file は選んだ物、name は端末が覚えている名前、discord は Discord の知らせ先の欄（空は、入れていない） */
export function beforeCreate<F extends ChosenFile>(file: F | null, name: string, discord = '', refuse = refuseNewReason): CreateStep<F> {
  const reason = refuse(file)
  if (reason || !file) return { do: 'show', message: reason ?? messages.nothingChosenNew }
  // 知らせ先は、入れた時だけ、形を確かめる（決まり「Discord への知らせ」）
  if (discord.trim() && !isDiscordWebhook(discord.trim())) return { do: 'show', message: messages.badDiscord }
  // 名前を入れていない端末は、名前を入れる画面へ
  if (!name.trim()) return { do: 'go', to: '/name' }
  return { do: 'send', file, name: name.trim() }
}

/** 場の番号の形（英数字16文字）か */
const isPlaceId = (value: string) => /^[a-z0-9]{16}$/.test(value)

/**
 * レビューの場の「＋」から来た時の、元の場の番号（決まり「タブ」）。行き先の `?from=` に入っている。
 * 無い時と、場の番号の形（英数字16文字）でない時は null（「＋」から来ていない）
 */
export function fromPlaceOf(search: string): string | null {
  const from = new URLSearchParams(search).get('from')
  return from && isPlaceId(from) ? from : null
}

/** 新しく始める画面の行き先。「＋」から来た時は、元の場の番号を持ったまま */
export function newPath(from: string | null): string {
  return from ? `/new?from=${from}` : '/new'
}

/** 「戻る」の行き先。「＋」から来た時は、元のレビューの場。そうでない時は、はじめ */
export function backPath(from: string | null): string {
  return from ? reviewPath(from) : '/'
}

/** 場ができた時の行き先（その場の、レビューの場） */
export function reviewPath(placeId: string): string {
  return `/review/${encodeURIComponent(placeId)}`
}

/** 場を作れなかった時。出す文と、選んだ物を覚えたままにするかを返す。reason は、Worker が返した error の語 */
export function afterFailed(reason: string): { message: string; keepFile: boolean } {
  if (reason === 'too_large') return { message: messages.tooLarge, keepFile: true }
  // 中身が画像でなかった時は、選んでいない形に戻す
  if (reason === 'unsupported_type') return { message: messages.nothingChosenNew, keepFile: false }
  if (reason === 'bad_discord') return { message: messages.badDiscord, keepFile: true }
  // GitHub から取り込む時。ログインが切れた時と、ファイルが無くなった・見られなくなった時
  if (reason === 'not_logged_in') return { message: messages.githubLogin, keepFile: true }
  if (reason === 'not_found') return { message: messages.githubNotFound, keepFile: true }
  if (reason === 'github_changed') return { message: messages.githubChanged, keepFile: true }
  if (reason === 'github_busy') return { message: messages.githubBusy, keepFile: true }
  if (reason === 'rate_limited') return { message: messages.githubRateLimited, keepFile: true }
  return { message: messages.failed, keepFile: true }
}

/** 新しく始める画面に戻ってきた時の、GitHub から選んだファイルの出どころ（行き先の state に、一覧の順で入っている）。無い時と、形が違う物がある時は [] */
export function githubChoiceOf(state: unknown): GithubSource[] {
  const github = (state as { github?: unknown } | null)?.github
  return Array.isArray(github) && github.every(isGithubSource) ? github : []
}

/** GitHub から選んだファイルを、中身を読む前に、選んだ物として扱う形（種類と名前だけ。大きさは、読んだ後に確かめる） */
export function githubPlaceholder(source: GithubSource): ChosenFile {
  return { size: 0, type: fileTypeOfPath(source.path) ?? '', name: sourceName(source) }
}

/** 場を作る途中で失敗した後の、1つ目のファイルの場の番号（行き先の state に入っているので、読み直しても残る）。無い時と、形が違う時は null */
export function firstPlaceOf(state: unknown): string | null {
  const first = (state as { first?: unknown } | null)?.first
  return typeof first === 'string' && isPlaceId(first) ? first : null
}

/** 名前を入れる画面をはさんで戻ってきた時の、自分で選んでいた HTML の幅（行き先の state に入っている）。選んでいなかった時は null */
export function keptWidthOf(state: unknown): HtmlWidth | null {
  const width = (state as { htmlWidth?: unknown } | null)?.htmlWidth
  return typeof width === 'string' && isHtmlWidth(width) ? width : null
}

// 名前を入れる画面をはさむ間の、Discord の知らせ先。秘密なので、ブラウザの履歴（行き先の state）には入れず、ここ（メモリ）に置く
let heldDiscord = ''

/** 知らせ先を置いておく。戻ってきた画面が読んだら、空にする */
export function holdDiscord(value: string): void {
  heldDiscord = value
}

export function readHeldDiscord(): string {
  return heldDiscord
}

/** 「＋」から来た時の、HTML の幅の初めの値（元の場のいちばん新しい版の幅）。画像の版など、幅が無い時と、場が無い時は null */
export function latestWidthOf(place: { versions: { htmlWidth?: string | null }[] } | null): HtmlWidth | null {
  const width = place?.versions.at(-1)?.htmlWidth
  return width && isHtmlWidth(width) ? width : null
}
