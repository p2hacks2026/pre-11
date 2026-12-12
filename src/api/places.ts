import { HTML_TYPE, type HtmlWidth, fileTypeOf } from '../../shared/files.ts'
import type { Move } from '../../shared/follow.ts'
import type { GithubSource } from '../../shared/github.ts'
import { MAX_LAYOUT_BYTES } from '../../shared/layout.ts'
import type { AnswerInput, Line, NoticeInput } from '../../shared/notices.ts'
import type { HistoryRow } from '../../shared/history.ts'
import { measureHtml } from './measure-html.ts'

// Worker の /api/places を呼ぶ所。

/** 置いた気づき。番号は、その場で置いた順に 1 から。versionNumber は、置いた版の番号 */
export type Notice = {
  number: number
  versionNumber: number
  lines: Line[]
  word: string
  /** ミニスペースの絵（決まり「ミニスペース」）。点は、ミニスペースの左上からの割合。無い時（見本など）は、絵の無い物として扱う */
  sketch?: Line[]
  createdAt: string
  createdBy: string
  /** 明かりが点いているか（決まり「明かり」）。「!」の数が 2 以上の時に点く。置いたばかりの気づきは false */
  lit: boolean
  /** 「直す!」が付いているか（決まり「「直す!」」）。無い時は、付いていない物として扱う */
  fixed?: boolean
  /** 「!」の数（決まり「「!」を足す」）。置いたばかりの気づきは 1 */
  bangs: number
  /** 「たしかに」を押した人の名前（置いた時の 1 の分は入らない）。Worker は、いつも付けて返す */
  bangNames?: string[]
  /** 解決した時にできた版の番号（決まり「解決」）。解決していない時と、7版より前の「直す!」の気づきは null */
  solvedVersion?: number | null
  /** 解決した人が入れた名前（決まり「名前の出方」） */
  solvedBy?: string | null
  /** その気づきに付いた答え（決まり「答え」）。置いた順 */
  answers: Answer[]
  /** 「◯◯さん取り組み中」の札の名前（決まり「取り組む」）。札が無い時は null。Worker は、いつも付けて返す（見本では、無くてもよい） */
  workingBy?: string | null
  /**
   * その気づきが出ている版と、その版の上での線の動かし方（決まり「気づきが付いてくる」）。版の古い順。1つ目は、置いた版。
   * Worker は、いつも付けて返す。無い時（見本など）は、置いた版にだけ出ている物として扱う（appearancesOf）
   */
  appearances?: Appearance[]
}

/** 気づきが出ている版1つ。move は、置いた版の上の割合 → この版の上の割合 */
export type Appearance = { versionNumber: number; move: Move }

/** 気づきに付いた答え。番号は、その気づきで置いた順に 1 から。versionNumber は、線を描いた版。lines は、線が無い時は [] */
export type Answer = {
  number: number
  versionNumber: number
  lines: Line[]
  word: string
  createdAt: string
  createdBy: string
}

export type Version = {
  number: number
  /** 'image' か 'html' */
  kind: string
  fileName: string
  fileUrl: string
  createdAt: string
  createdBy: string
  /** HTML の出る幅。HTML の版だけに付く（決まり「HTML の置き方」） */
  htmlWidth?: HtmlWidth
  /** GitHub から取り込んだ版の出どころ。GitHub から取り込んだ版だけに付く。取り込んだ時刻は createdAt（決まり「版の出どころ」） */
  github?: GithubSource
  /** GitHub の出どころが無い、移った先の画面のタブの版だけに付く、画面の path（決まり「移った先の画面」。Web のアプリの版は github.screen） */
  screen?: string
}

/** 版の、移った先の画面の path（Web のアプリの版は github.screen、GitHub の出どころが無い版は screen）。元のタブの版は undefined（最初の画面 `/`） */
export const screenOfVersion = (version: Pick<Version, 'github' | 'screen'>): string | undefined => version.github?.screen ?? version.screen

/**
 * 直した後の画面（解決で足す版）の、画面の path。GitHub から取り込んだ物は、その出どころの path。端末の HTML は、選んだ時に入れた screen
 * （そのタブの1つ目の版が、GitHub の出どころ無しの、移った先のタブの版なら、その path。SolveFlow の choose。Worker も、タブから同じに引き継ぐ。決まり「移った先の画面」。
 * 画像は引き継がない。Web のアプリのタブの1つ目の版には、screen が無い（github.screen にある）ので、引き継がない）
 */
export const screenOfAfter = (after: { github: GithubSource | null; kind?: string; screen?: string }): string | undefined => (after.github ? after.github.screen : after.kind === 'image' ? undefined : after.screen)

export type Place = {
  id: string
  createdAt: string
  createdBy: string
  /** 場の合言葉（英数字8文字）。合言葉を足す前に作った場は null。テストの見本では、無くてもよい（決まり「場の URL と合言葉」） */
  password?: string | null
  versions: Version[]
  /** 置いた気づき（番号の順） */
  notices: Notice[]
  /** つながった場ごとのタブ（決まり「タブ」。作った順）。テストの見本では、無くてもよい */
  tabs?: PlaceTab[]
}

/** タブ1つ（場1つ）。名前は、その場の1つ目の版のファイルの名前。open は、解決していない気づきの数 */
export type PlaceTab = {
  placeId: string
  fileName: string
  open: number
  /** Web のアプリの版のタブだけ。同じアプリ（リポジトリ・ブランチ・フォルダ）の見分け（決まり「移った先の画面」） */
  app?: { repo: string; branch: string; path: string }
  /** 移った先の画面のタブだけ。画面の path。元のタブには無い（最初の画面 `/`） */
  screen?: string
  /** GitHub の出どころが無い、移った先の画面のタブだけ。元のタブ（最初の画面のタブ）の場の番号。同じアプリの見分け（Kotlin の版と、ふつうの HTML の版。決まり「移った先の画面」） */
  screenOf?: string
}

/** 場を作れなかった時の理由。too_large は、ファイルが上限より大きい */
export class CreatePlaceError extends Error {
  readonly reason: string
  constructor(reason: string) {
    super(reason)
    this.reason = reason
  }
}

/** 画面のファイルを送る時のヘッダー（場を作る時と、直した画面を足す時で同じ） */
function uploadHeaders(
  file: File,
  name: string,
  htmlWidth: HtmlWidth,
  discord = '',
  github: GithubSource | null = null,
  from: string | null = null,
  build: string | null = null,
  screen: string | null = null,
  sendScreen = true,
): Record<string, string> {
  return {
    // ブラウザが種類を付けなかった .html も、HTML として送る
    'Content-Type': fileTypeOf(file),
    // ヘッダーには日本語をそのまま入れられないので、URL 用の形に直して送る
    'X-File-Name': encodeURIComponent(file.name),
    'X-Name': encodeURIComponent(name),
    ...(fileTypeOf(file) === HTML_TYPE ? { 'X-Html-Width': htmlWidth } : {}),
    // Discord の知らせ先（場を作る時だけ。入れていない時は、送らない）
    ...(discord.trim() ? { 'X-Discord-Webhook': encodeURIComponent(discord.trim()) } : {}),
    // GitHub から取り込んだファイルの出どころ（決まり「ファイルを選ぶ」）。Worker が、GitHub で見られるかを確かめて、版に残す
    ...(github
      ? {
          'X-Github-Repo': encodeURIComponent(github.repo),
          'X-Github-Branch': encodeURIComponent(github.branch),
          'X-Github-Path': encodeURIComponent(github.path),
          // 移った先の画面のタブの版だけ（決まり「移った先の画面」）
          ...(github.screen ? { 'X-Github-Screen': encodeURIComponent(github.screen) } : {}),
          // Processing のスケッチのフォルダの版（端末でまとめた HTML。決まり「Processing の取り込み」）
          ...(github.processing ? { 'X-Github-Processing': '1' } : {}),
        }
      : {}),
    // Web のアプリを組み立てた HTML の時の、頼んだ番号（Worker が、組み立ての結果と同じ物かを確かめる）
    ...(build ? { 'X-Github-Build': build } : {}),
    // レビューの場の「＋」から作る時の、元の場の番号（決まり「タブ」。場を作る時だけ）
    ...(from ? { 'X-From-Place': from } : {}),
    // GitHub の出どころが無い、移った先の画面のタブの時の、画面の path（決まり「移った先の画面」。X-File-Name も同じ path）
    ...(screen && sendScreen ? { 'X-Screen': encodeURIComponent(screen) } : {}),
  }
}

/**
 * 送る本文。HTML の時は、端末の中で部品の地図を測り、本文の頭に付ける（決まり「気づきが付いてくる」）。
 * 地図の長さは X-Layout-Length で知らせる。測れなかった時と、地図が上限より大きい時は、ファイルだけを送る（地図の無い版になる）
 */
async function uploadBody(
  file: File,
  name: string,
  htmlWidth: HtmlWidth,
  discord = '',
  github: GithubSource | null = null,
  from: string | null = null,
  build: string | null = null,
  screen: string | null = null,
  sendScreen = true,
): Promise<{ headers: Record<string, string>; body: Blob }> {
  const headers = uploadHeaders(file, name, htmlWidth, discord, github, from, build, screen, sendScreen)
  const layout = fileTypeOf(file) === HTML_TYPE ? await measureHtml(file, htmlWidth, github?.screen ?? screen) : null
  if (!layout) return { headers, body: file }
  const head = new TextEncoder().encode(JSON.stringify(layout))
  if (head.byteLength > MAX_LAYOUT_BYTES) return { headers, body: file }
  return { headers: { ...headers, 'X-Layout-Length': String(head.byteLength) }, body: new Blob([head, file]) }
}

/**
 * 選んだファイルを1つ目の版にして、場を作る。できた場の番号を返す。htmlWidth は、HTML の時の出る幅。discord は、Discord の知らせ先（無くてもよい）。
 * github は、GitHub から取り込んだファイルの出どころ（端末のファイルの時は null）。
 * from は、レビューの場の「＋」から作る時の、元の場の番号（決まり「タブ」。できた場が元の場とつながり、元の場の知らせ先を使う）。
 * build は、Web のアプリを組み立てた HTML の時の、頼んだ番号。
 * screen は、GitHub の出どころが無い、移った先の画面のタブを作る時の、画面の path（from と base も要る。決まり「移った先の画面」）
 */
export async function createPlace(
  file: File,
  name: string,
  signal?: AbortSignal,
  htmlWidth: HtmlWidth = 'phone',
  discord = '',
  github: GithubSource | null = null,
  from: string | null = null,
  build: string | null = null,
  base: number | null = null,
  screen: string | null = null,
): Promise<string> {
  const { headers, body } = await uploadBody(file, name, htmlWidth, discord, github, from, build, screen)
  // 移った先の画面のタブを作る時の、元のタブが見せていた版の番号（決まり「移った先の画面」）
  if (base !== null) headers['X-Base-Version'] = String(base)
  const response = await fetch('/api/places', { method: 'POST', signal, headers, body })
  const data = (await response.json().catch(() => ({}))) as { placeId?: string; error?: string }
  if (!response.ok || !data.placeId) throw new CreatePlaceError(data.error ?? 'failed')
  return data.placeId
}

/**
 * 解決にする（決まり「解決」）。修正後の画面を新しい版にして、numbers の気づきを解決にする。できた版の番号を返す。
 * base は、前の画面にした版の番号（その間にほかの人が版を足していたら、断られる）。
 * github は、「最新を取り込む」の時の出どころ（決まり「最新を取り込む」）。HTML の時は、端末のファイルと同じく、部品の地図を測ってから送る。
 * 断られた時は、理由（error の語）を持ったエラー（CreatePlaceError）を投げる
 */
export async function addVersion(
  placeId: string,
  file: File,
  name: string,
  htmlWidth: HtmlWidth,
  solve: { numbers: number[]; base: number },
  github: GithubSource | null = null,
  build: string | null = null,
  screen: string | null = null,
): Promise<number> {
  // screen は、GitHub の出どころが無い、移った先の画面のタブに版を足す時の、そのタブの path（部品の地図を、その画面で測る。送るヘッダーは無く、Worker が、タブから引き継ぐ）
  const upload = await uploadBody(file, name, htmlWidth, '', github, null, build, github ? null : screen, false)
  const headers = { ...upload.headers, 'X-Solve': solve.numbers.join(','), 'X-Base-Version': String(solve.base) }
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/versions`, { method: 'POST', headers, body: upload.body })
  const data = (await response.json().catch(() => ({}))) as { number?: number; error?: string }
  if (!response.ok || typeof data.number !== 'number') throw new CreatePlaceError(data.error ?? 'failed')
  return data.number
}

/** 場の2つの数。open は解決していない気づきの数、lit は灯った明かり（解決した気づき）の数 */
export type PlaceCounts = { placeId: string; open: number; lit: number }

/** 覚えている場の数を、まとめて読む（決まり「前に入った場」）。無くなった場は、返事に載らない。読めなかった時は、エラーを投げる */
export async function fetchPlaceCounts(placeIds: string[]): Promise<PlaceCounts[]> {
  const response = await fetch('/api/places/counts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ placeIds }),
  })
  const data = (await response.json().catch(() => ({}))) as { places?: PlaceCounts[] }
  if (!response.ok || !Array.isArray(data.places)) throw new Error(`場の数を読めませんでした（${response.status}）`)
  return data.places
}

/** 合言葉で場を開く（決まり「途中の場を開く」）。その合言葉の場の番号を返す。その合言葉の場が無い時は null */
export async function openPlace(password: string): Promise<string | null> {
  const response = await fetch('/api/places/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  if (response.status === 404) return null
  const data = (await response.json().catch(() => ({}))) as { placeId?: string }
  if (!response.ok || typeof data.placeId !== 'string') throw new Error(`場を開けませんでした（${response.status}）`)
  return data.placeId
}

/** 場を読む。無い場は null */
export async function fetchPlace(placeId: string): Promise<Place | null> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`場を読めませんでした（${response.status}）`)
  return (await response.json()) as Place
}

/** 気づきを置く。置いた気づき（番号が付いた物）を返す。断られた時は、理由（error の語）を持ったエラーを投げる */
export async function placeNotice(placeId: string, notice: NoticeInput, name: string, versionNumber?: number): Promise<Notice> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Name': encodeURIComponent(name),
    },
    // 描いた版も送る（その間にほかの人が版を足していたら、断られる）
    body: JSON.stringify(versionNumber === undefined ? notice : { ...notice, versionNumber }),
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || typeof data.number !== 'number') throw new Error(data.error ?? 'failed')
  return data as Notice
}

/**
 * 「取り組む」の札を付ける（working が true）・外す（false）（決まり「取り組む」）。変えた後の気づきを返す（札の名前は workingBy）。
 * もう別の人の札が付いている時は、その人の札のままの気づきが返る。断られた時は、理由（error の語）を持ったエラーを投げる
 */
export async function setWorking(placeId: string, noticeNumber: number, working: boolean, name: string): Promise<Notice> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${noticeNumber}/work`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-Name': encodeURIComponent(name),
    },
    body: JSON.stringify({ working }),
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || data.workingBy === undefined) throw new Error(data.error ?? 'failed')
  return data as Notice
}

/**
 * 気づきを取り下げる（決まり「取り下げる」）。誰でも取り下げられる。取り下げた気づきは、レビューの場から無くなる（元に戻せない）。
 * 断られた時は、理由（error の語）を持ったエラーを投げる（解決した気づきは solved、もう無い気づきは not_found）
 */
export async function withdrawNotice(placeId: string, noticeNumber: number, name: string): Promise<void> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${noticeNumber}/withdraw`, {
    method: 'POST',
    headers: { 'X-Name': encodeURIComponent(name) },
  })
  const data = (await response.json().catch(() => ({}))) as { number?: number; error?: string }
  if (!response.ok || data.number !== noticeNumber) throw new Error(data.error ?? 'failed')
}

/** 同じ操作を繰り返した時は、数を変えずに again を返す。 */
export function addBang(placeId: string, noticeNumber: number, name: string) {
  return changeBang(placeId, noticeNumber, name, 'POST')
}

export function removeBang(placeId: string, noticeNumber: number, name: string) {
  return changeBang(placeId, noticeNumber, name, 'DELETE')
}

async function changeBang(placeId: string, noticeNumber: number, name: string, method: 'POST' | 'DELETE'): Promise<Notice & { again?: boolean }> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${noticeNumber}/bangs`, {
    method,
    headers: { 'X-Name': encodeURIComponent(name) },
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || data.number !== noticeNumber || typeof data.bangs !== 'number') throw new Error(data.error ?? 'failed')
  return data as Notice
}

/** ミニメモが上限（200本）に達していて、足せなかった時の文（決まり「ミニメモ」） */
export const MEMO_FULL_MESSAGE = 'これ以上は、描けません'

/**
 * ミニメモに描き足す（決まり「ミニメモ」）。lines は、「のせる」までに描いた線の全部（点は、ミニメモの左上からの割合。消しゴムも線）。
 * 足した後の気づきを返す（ミニメモの絵は sketch）。断られた時は、理由（error の語）を持ったエラーを投げる（200本を超える時は memo_full）
 */
export async function addMemo(placeId: string, noticeNumber: number, lines: Line[], name: string): Promise<Notice> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${noticeNumber}/memo`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Name': encodeURIComponent(name),
    },
    body: JSON.stringify({ lines }),
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || !Array.isArray(data.sketch)) throw new Error(data.error ?? 'failed')
  return data as Notice
}

/** 返信を置く（決まり「返信」）。返信を足した後の気づきを返す。断られた時は、理由（error の語）を持ったエラーを投げる */
export async function placeAnswer(placeId: string, noticeNumber: number, answer: AnswerInput, name: string): Promise<Notice> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/notices/${noticeNumber}/answers`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Name': encodeURIComponent(name),
    },
    body: JSON.stringify(answer),
  })
  const data = (await response.json().catch(() => ({}))) as Partial<Notice> & { error?: string }
  if (!response.ok || data.number !== noticeNumber || !Array.isArray(data.answers)) throw new Error(data.error ?? 'failed')
  return data as Notice
}

/** 変更の履歴を読む（新しい順）。無い場の時は null。読めなかった時は、エラーを投げる（決まり「変更の履歴」） */
export async function fetchHistory(placeId: string): Promise<HistoryRow[] | null> {
  const response = await fetch(`/api/places/${encodeURIComponent(placeId)}/history`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`変更の履歴を読めませんでした（${response.status}）`)
  const data = (await response.json()) as { rows?: HistoryRow[] }
  if (!Array.isArray(data.rows)) throw new Error('変更の履歴を読めませんでした')
  return data.rows
}

/** 気づきが出ている版（決まり「気づきが付いてくる」）。appearances が無い時は、置いた版にだけ出ている */
export function appearancesOf(notice: Notice): Appearance[] {
  return notice.appearances ?? [{ versionNumber: notice.versionNumber, move: { sx: 1, sy: 1, tx: 0, ty: 0 } }]
}
