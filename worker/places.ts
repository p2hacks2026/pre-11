import { HTML_HEAD_BYTES, HTML_SIZES, HTML_TYPE, IMAGE_HEAD_BYTES, IMAGE_TYPES, MAX_FILE_BYTES, htmlContentType, imageTypeOf, isHtmlWidth } from '../shared/files.ts'
import { type Layout, MAX_LAYOUT_BYTES, checkLayout } from '../shared/layout.ts'
import { NOTICE_STATE_SQL, checkSolvable, followStatements, listNotices, solveStatement } from './notices.ts'
import { historyStatement, historyStatementIfVersion } from './history.ts'
import { isDiscordWebhook } from '../shared/discord.ts'
import { isScreenPath } from '../shared/github.ts'
import { normalizePassword } from '../shared/password.ts'
import { notifyDiscord } from './discord.ts'
import { blobShaOfStream, checkSource, matchSource, namedSource } from './github-files.ts'
import { MAX_NAME_LENGTH, readHeader, refuse, withLength } from './requests.ts'
import { type VersionSource, checkBuild } from './builds.ts'

// 場と版を、D1（表）と R2（ファイル）に置く・読む。

/** 英小文字と数字を、length 文字。推測しにくい */
function randomLetters(length: number): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789'
  // 36 で割り切れる 252 より小さい値だけを使う（文字の出やすさを、そろえるため）
  const out: string[] = []
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < 252 && out.length < length) out.push(letters[byte % 36])
    }
  }
  return out.join('')
}

/** 場の番号。推測しにくい、英数字16文字 */
export function newPlaceId(): string {
  return randomLetters(16)
}

/** 場の合言葉。道具が決める、英数字8文字（決まり「場の URL と合言葉」） */
export function newPassword(): string {
  return randomLetters(8)
}

function fileKey(placeId: string, versionNumber: number): string {
  return `places/${placeId}/versions/${versionNumber}`
}

/** 送られてきた画面のファイル（場を作る時と、直した画面を足す時に、同じ形で受け取る） */
type Upload = {
  body: ReadableStream
  createdBy: string
  size: number
  contentType: string
  isHtml: boolean
  /** HTML の出る幅。画像の時は null */
  htmlWidth: string | null
  fileName: string
  /** 本文の頭にある、部品の地図の長さ（バイト）。無い時は null（決まり「気づきが付いてくる」） */
  layoutLength: number | null
}

/**
 * 送られてきたファイルと名前を確かめる。断る時は、返事（Response）を返す。
 * 本文は、ファイルそのもの。Content-Type は、ファイルの種類。
 * X-File-Name は、選んだ物の名前。X-Name は、送る人の名前（どちらも encodeURIComponent した物）。
 * HTML の時は、X-Html-Width に、出る幅（phone か pc）を入れる（決まり「HTML の置き方」）。
 * HTML の時は、本文の頭に、部品の地図（JSON）を付けてよい（決まり「気づきが付いてくる」）。その時は、X-Layout-Length に、地図の長さ（バイト）を入れる。
 * 本文は「地図、続けてファイル」になり、Content-Length は、その合計。
 */
function readUpload(request: Request): Upload | Response {
  const createdBy = readHeader(request, 'X-Name')
  if (!createdBy) return refuse(400, 'no_name')
  // 文字の数は、見た目の1文字に近い数え方（絵文字を2と数えない）。名前を入れる画面で入れられる名前は、必ず通る
  if ([...createdBy].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  const total = Number(request.headers.get('Content-Length') ?? '')
  if (!request.body || !Number.isInteger(total) || total <= 0) return refuse(400, 'no_file')
  const layoutHeader = request.headers.get('X-Layout-Length')
  const layoutLength = layoutHeader === null ? null : Number(layoutHeader)
  if (layoutLength !== null && !(/^[1-9][0-9]{0,8}$/.test(layoutHeader ?? '') && layoutLength <= MAX_LAYOUT_BYTES && layoutLength < total)) {
    return refuse(400, 'bad_layout')
  }
  const size = total - (layoutLength ?? 0)
  if (size > MAX_FILE_BYTES) return refuse(413, 'too_large')

  const contentType = (request.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
  const isHtml = contentType === HTML_TYPE
  if (!isHtml && !IMAGE_TYPES.includes(contentType)) return refuse(415, 'unsupported_type')
  const htmlWidth = (request.headers.get('X-Html-Width') ?? '').trim()
  if (isHtml && !isHtmlWidth(htmlWidth)) return refuse(400, 'no_html_width')
  // 部品の地図は、HTML の版だけ
  if (layoutLength !== null && !isHtml) return refuse(400, 'bad_layout')

  const fileName = readHeader(request, 'X-File-Name').slice(0, 255)
  if (!fileName) return refuse(400, 'no_file')
  return { body: request.body, createdBy, size, contentType, isHtml, htmlWidth: isHtml ? htmlWidth : null, fileName, layoutLength }
}

/**
 * 本文の頭から、部品の地図を読む。残り（ファイル）は、upload.body に入れ直す。
 * 地図が無い時は null。地図が決めた形でない時は、断る返事（Response）を返す。
 * 地図は、送る人の端末で測った物なので、形・数・大きさと、幅が HTML の出る幅と同じかを確かめる
 */
async function takeLayout(upload: Upload): Promise<Layout | null | Response> {
  if (upload.layoutLength === null) return null
  const split = await splitHead(upload.body, upload.layoutLength)
  if (!split) return refuse(400, 'bad_layout')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(split.head))
  } catch {
    return refuse(400, 'bad_layout')
  }
  const layout = checkLayout(value)
  const width = upload.htmlWidth && isHtmlWidth(upload.htmlWidth) ? HTML_SIZES[upload.htmlWidth].width : null
  if (!layout || layout.width !== width) return refuse(400, 'bad_layout')
  upload.body = withLength(split.rest, upload.size)
  return layout
}

/** 流れの頭から length バイトを読み、残りを、別の流れにする。length に足りない時は null */
async function splitHead(body: ReadableStream<Uint8Array>, length: number): Promise<{ head: Uint8Array; rest: ReadableStream<Uint8Array> } | null> {
  const reader = body.getReader()
  const head = new Uint8Array(length)
  let filled = 0
  let leftover: Uint8Array | null = null
  while (filled < length) {
    const { done, value } = await reader.read()
    if (done) return null
    const take = Math.min(length - filled, value.byteLength)
    head.set(value.subarray(0, take), filled)
    filled += take
    if (take < value.byteLength) leftover = value.subarray(take)
  }
  const rest = new ReadableStream<Uint8Array>({
    start(controller) {
      if (leftover) controller.enqueue(leftover)
    },
    async pull(controller) {
      const { done, value } = await reader.read()
      if (done) controller.close()
      else controller.enqueue(value)
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })
  return { head, rest }
}

/** 表に入れた部品の地図を読む。無い時と、読めない時は null */
export function parseLayout(text: string | null): Layout | null {
  if (!text) return null
  try {
    return checkLayout(JSON.parse(text))
  } catch {
    return null
  }
}

/**
 * ファイルを R2 に置く。中身が名乗った種類の画像でない時は、置いた物を片付けて、断る返事を返す。置けた時は null。
 * ファイルは、溜めずに、そのまま R2 へ流す（大きいファイルで、Worker の記憶を使い切らないように）
 */
async function putUpload(env: Env, key: string, upload: Upload): Promise<Response | null> {
  await env.FILES.put(key, upload.body, { httpMetadata: { contentType: upload.contentType } })
  // 画像は、名乗った種類と、中身が合うかを見る（名前だけ .png にした、画像でない物を、版にしないため）。
  // HTML は、ほかのファイルを読む物も、崩れていても、断らずにそのまま置く（決まり「HTML の置き方」）
  if (upload.isHtml) return null
  let actualType: string | null
  try {
    const head = await env.FILES.get(key, { range: { offset: 0, length: IMAGE_HEAD_BYTES } })
    actualType = head ? imageTypeOf(new Uint8Array(await head.arrayBuffer())) : null
  } catch (error) {
    // 確かめる途中で失敗した時も、置いた物を片付ける
    await env.FILES.delete(key)
    throw error
  }
  if (actualType === upload.contentType) return null
  await env.FILES.delete(key)
  return refuse(415, 'unsupported_type')
}

/** 版の表の列（場の番号と版の番号の後ろ）。versionValues と同じ順 */
const VERSION_COLUMNS = 'kind, content_type, file_key, file_name, size, created_at, created_by, html_width, layout, github_repo, github_branch, github_path, github_sha, github_commit, github_screen, screen_origin'
/** VERSION_COLUMNS の分だけの ? */
const VERSION_MARKS = VERSION_COLUMNS.split(',').map(() => '?').join(', ')

/** GitHub の出どころが無い、移った先の画面のタブの版の、画面の path と、元のタブ（最初の画面のタブ）の場の番号（決まり「移った先の画面」） */
type ScreenTab = { screen: string; origin: string }

/** 版の表に入れる値（場の番号と版の番号の後ろ）。source は、GitHub から取り込んだ版の出どころ（端末のファイルは null） */
function versionValues(upload: Upload, key: string, now: string, layout: Layout | null, source: VersionSource | null = null, screenTab: ScreenTab | null = null) {
  return [
    upload.isHtml ? 'html' : 'image',
    upload.contentType,
    key,
    upload.fileName,
    upload.size,
    now,
    upload.createdBy,
    upload.htmlWidth,
    layout ? JSON.stringify(layout) : null,
    source?.repo ?? null,
    source?.branch ?? null,
    source?.path ?? null,
    source?.sha ?? null,
    source?.commit ?? null,
    source?.screen ?? screenTab?.screen ?? null,
    screenTab?.origin ?? null,
  ] as const
}

/** 「＋」から作る時の、元の場 */
type FromPlace = { id: string; group_id: string | null; discord_webhook: string | null }

/**
 * レビューの場の「＋」から作る時の、元の場（決まり「タブ」）。X-From-Place に、元の場の番号を入れる。
 * 入れていない時は null（つながらない場）。その場が無い時は、400 と bad_from
 */
async function readFromPlace(request: Request, env: Env): Promise<FromPlace | null | Response> {
  const fromId = request.headers.get('X-From-Place')
  if (fromId === null) return null
  if (!/^[a-z0-9]{16}$/.test(fromId)) return refuse(400, 'bad_from')
  const from = await env.DB.prepare('SELECT id, group_id, discord_webhook FROM places WHERE id = ?').bind(fromId).first<FromPlace>()
  return from ?? refuse(400, 'bad_from')
}

/**
 * 添えられた出どころを確かめる。X-Github-Build（組み立ての頼んだ番号）がある時は、Web のアプリの版なので、
 * 組み立ての結果と比べる（決まり「Web のアプリの組み立て」）。無い時は、GitHub のファイルか Kotlin
 */
async function checkNamedSource(request: Request, env: Env, upload: Upload): Promise<VersionSource | null | Response> {
  // 画面の path（Web のアプリの、移った先の画面のタブ）は、形を確かめる
  const named = namedSource(request)
  if (named?.screen !== undefined && !isScreenPath(named.screen)) return refuse(400, 'bad_source')
  return request.headers.get('X-Github-Build') === null ? checkSource(request, env, upload) : checkBuild(request, env, upload)
}

/**
 * 移った先の画面のタブを作る時の出どころを確かめる（決まり「移った先の画面」。X-Github-Screen があって、X-Github-Build が無い時）。
 * 元のタブ（X-From-Place）の、いちばん新しい版が、Web のアプリの版で、X-Github-* のリポジトリ・ブランチ・フォルダが同じで、
 * 送られたファイルが HTML で、大きさが同じ時だけ、認める。中身が同じかは、R2 へ流しながら、元の版の印（sha）で比べる（matchSource。違う時は 400 と bad_build）
 */
async function checkScreenSource(request: Request, env: Env, upload: Upload, from: FromPlace | null): Promise<VersionSource | Response> {
  const named = namedSource(request)
  // タブの名前は、画面の path（決まり「移った先の画面」）
  if (!named || named.screen === undefined || !isScreenPath(named.screen) || !from || upload.contentType !== HTML_TYPE || upload.fileName !== named.screen) return refuse(400, 'bad_source')
  // 元にする版は、元のタブが見せていた版（X-Base-Version）。無い時は、いちばん新しい版。見せていた版が古くても、作れる
  const baseHeader = request.headers.get('X-Base-Version')
  if (baseHeader !== null && !/^[1-9][0-9]{0,8}$/.test(baseHeader)) return refuse(400, 'bad_source')
  const origin = await env.DB.prepare(
    `SELECT github_repo, github_branch, github_path, github_sha, github_commit, size FROM versions WHERE place_id = ?1 ${baseHeader === null ? '' : 'AND number = ?2'} ORDER BY number DESC LIMIT 1`,
  )
    .bind(...(baseHeader === null ? [from.id] : [from.id, Number(baseHeader)]))
    .first<{ github_repo: string | null; github_branch: string | null; github_path: string | null; github_sha: string | null; github_commit: string | null; size: number }>()
  if (!origin?.github_commit || !origin.github_sha) return refuse(400, 'bad_source')
  if (origin.github_repo !== named.repo || origin.github_branch !== named.branch || origin.github_path !== named.path || origin.size !== upload.size) return refuse(400, 'bad_source')
  return { ...named, sha: origin.github_sha, bundled: false, commit: origin.github_commit }
}

/**
 * GitHub の出どころが無い、移った先の画面のタブを作る時の確かめ（決まり「移った先の画面」の、Kotlin の版と、ふつうの HTML の版。X-Screen がある時）。
 * X-Screen は画面の path、X-From-Place は元のタブの場、X-Base-Version は元のタブが見せていた版（無い時は、いちばん新しい版）、X-File-Name は同じ path。
 * 元の版が HTML で、Web のアプリの版（github_commit がある）でなく、送られたファイルが HTML で、大きさが同じ時だけ、認める（それ以外は 400 と bad_source。
 * Web のアプリの版は、X-Github-Screen の道だけ）。元の版には GitHub の側の印が残っていないので、中身が同じかは、R2 の元のファイルから印を測って、
 * 送られた中身を R2 へ流しながら測る印と比べる（matchSource。違う時は 400 と bad_build）。
 * origin は、元のタブ（最初の画面のタブ）の場の番号。元のタブが移った先のタブの時は、そのタブの元のタブを入れる
 */
async function checkScreenTab(request: Request, env: Env, upload: Upload, from: FromPlace | null): Promise<{ screenTab: ScreenTab; sha: string } | Response> {
  const screen = readHeader(request, 'X-Screen')
  // GitHub の出どころ（Web のアプリの道）とは、一緒に送れない
  const withGithub = ['X-Github-Repo', 'X-Github-Branch', 'X-Github-Path', 'X-Github-Screen', 'X-Github-Build'].some((name) => request.headers.get(name) !== null)
  if (withGithub || !isScreenPath(screen) || !from || upload.contentType !== HTML_TYPE || upload.fileName !== screen) return refuse(400, 'bad_source')
  const baseHeader = request.headers.get('X-Base-Version')
  if (baseHeader !== null && !/^[1-9][0-9]{0,8}$/.test(baseHeader)) return refuse(400, 'bad_source')
  const base = await env.DB.prepare(
    `SELECT content_type, file_key, size, github_commit FROM versions WHERE place_id = ?1 ${baseHeader === null ? '' : 'AND number = ?2'} ORDER BY number DESC LIMIT 1`,
  )
    .bind(...(baseHeader === null ? [from.id] : [from.id, Number(baseHeader)]))
    .first<{ content_type: string; file_key: string; size: number; github_commit: string | null }>()
  if (!base || base.content_type !== HTML_TYPE || base.github_commit || base.size !== upload.size) return refuse(400, 'bad_source')
  // Web のアプリのタブ（1つ目の版に github_commit がある）は、X-Github-Screen の道だけ。端末の HTML を足した後でも、出どころ無しの道では作れない
  const first = await env.DB.prepare('SELECT screen_origin, github_commit FROM versions WHERE place_id = ? AND number = 1').bind(from.id).first<{ screen_origin: string | null; github_commit: string | null }>()
  if (first?.github_commit) return refuse(400, 'bad_source')
  const file = await env.FILES.get(base.file_key)
  if (!file) return refuse(400, 'bad_source')
  const sha = await blobShaOfStream(file.body, base.size, 40)
  return { screenTab: { screen, origin: first?.screen_origin ?? from.id }, sha }
}

/**
 * 移った先の画面のタブ（GitHub の出どころ無し）に、HTML の版を足す時に、引き継ぐ物（画像の版は、引き継がない）。
 * タブの1つ目の版が持つ物から引き継ぐ。Web のアプリの、移った先のタブ（screen_origin が無い）は、対象外
 */
async function screenTabOf(env: Env, placeId: string): Promise<ScreenTab | null> {
  const first = await env.DB.prepare('SELECT github_screen, screen_origin FROM versions WHERE place_id = ? AND number = 1').bind(placeId).first<{ github_screen: string | null; screen_origin: string | null }>()
  return first?.github_screen && first.screen_origin ? { screen: first.github_screen, origin: first.screen_origin } : null
}

/**
 * 場を作る。POST /api/places（送り方は readUpload）。
 * X-From-Place（「＋」から作る時の、元の場の番号）を入れると、元の場とつながり、元の場の Discord の知らせ先を使う（X-Discord-Webhook は使わない）
 */
export async function createPlace(request: Request, env: Env): Promise<Response> {
  const upload = readUpload(request)
  if (upload instanceof Response) return upload
  // Discord の知らせ先（決まり「Discord への知らせ」）。入れていない時は、空。形が違う時は、断る
  // レビューの場の「＋」から作る時は、元の場（決まり「タブ」）。元の場とつなぎ、元の場の知らせ先を、そのまま使う
  const from = await readFromPlace(request, env)
  if (from instanceof Response) return from
  const discord = from ? (from.discord_webhook ?? '') : readHeader(request, 'X-Discord-Webhook')
  if (!from && discord && !isDiscordWebhook(discord)) return refuse(400, 'bad_discord')

  // GitHub から取り込んだ時は、出どころを確かめる（決まり「ファイルを選ぶ」）。端末のファイルの時は null。
  // 移った先の画面のタブ（X-Github-Screen）は、組み立てを頼まずに、元のタブの版と同じ HTML で作る（決まり「移った先の画面」）
  const named = namedSource(request)
  // GitHub の出どころが無い、移った先の画面のタブ（X-Screen）は、元のタブの版と同じ HTML で作る（決まり「移った先の画面」）
  const checkedScreen = request.headers.get('X-Screen') === null ? null : await checkScreenTab(request, env, upload, from)
  if (checkedScreen instanceof Response) return checkedScreen
  const screenTab = checkedScreen?.screenTab ?? null
  const source = checkedScreen
    ? null
    : named?.screen === undefined
      ? await checkNamedSource(request, env, upload)
      : request.headers.get('X-Github-Build') === null
        ? await checkScreenSource(request, env, upload, from)
        : refuse(400, 'bad_source')
  if (source instanceof Response) return source

  const layout = await takeLayout(upload)
  if (layout instanceof Response) return layout
  // 中身が GitHub の側のファイルと同じかは、R2 へ流しながら測る
  const matching = checkedScreen
    ? matchSource(upload, { repo: '', branch: '', path: '', sha: checkedScreen.sha, bundled: false }, withLength)
    : source
      ? matchSource(upload, source, withLength)
      : null

  const placeId = newPlaceId()
  const key = fileKey(placeId, 1)
  const now = new Date().toISOString()

  const refused = await putUpload(env, key, upload)
  if (refused) return refused
  if (checkedScreen && matching) {
    // 元の版と中身が違う時は、置いた物を片付けて断る
    if ((await matching) === null) {
      await env.FILES.delete(key)
      return refuse(400, 'bad_build')
    }
  } else if (source && matching) {
    const sha = await matching
    if (sha === null) {
      // Kotlin は比べる相手が無いので、null は、測れなかった時だけ
      if (source.bundled) {
        await env.FILES.delete(key)
        throw new Error('版の印を測れなかった')
      }
      // 端末が読んだ物と、GitHub の側の中身が違う（読んだ後に変わった、別の中身を送った）時は、出どころと中身がずれるので、置いた物を片付けて断る
      await env.FILES.delete(key)
      return source.commit ? refuse(400, 'bad_build') : refuse(409, 'github_changed')
    }
    source.sha = sha
  }
  try {
    await env.DB.batch([
      // 合言葉は、場を作った時に決まる（決まり「場の URL と合言葉」）
      env.DB.prepare('INSERT INTO places (id, created_at, created_by, password, discord_webhook, group_id) VALUES (?, ?, ?, ?, ?, ?)').bind(
        placeId,
        now,
        upload.createdBy,
        newPassword(),
        discord || null,
        from ? (from.group_id ?? from.id) : null,
      ),
      env.DB.prepare(`INSERT INTO versions (place_id, number, ${VERSION_COLUMNS}) VALUES (?, 1, ${VERSION_MARKS})`).bind(placeId, ...versionValues(upload, key, now, layout, source, screenTab)),
      // 変更の履歴に「場を作った」を残す（決まり「変更の履歴」）
      historyStatement(env, placeId, { kind: 'place_created', version: 1, at: now, by: upload.createdBy }),
    ])
  } catch (error) {
    // 途中で失敗した時は、置いたファイルを片付ける（場も版も、できていない形に戻す）
    await env.FILES.delete(key)
    throw error
  }
  await notifyDiscord(env, request, placeId, { kind: 'place_created', by: upload.createdBy })
  return Response.json({ placeId }, { status: 201 })
}

/**
 * 「最新を取り込む」で添えられた出どころを確かめる（決まり「最新を取り込む」）。添えていない時は null（端末のファイル）。
 * 出どころは、その場のいちばん新しい「GitHub から取り込んだ版」と、同じリポジトリ、ブランチ、ファイルでないといけない（ほかの所からは、版を足せない）。
 * GitHub の側の中身の印が、その版と同じ時は、版を増やさず、409 と unchanged。
 * Kotlin（まとめた HTML が版になる）は、ここでは比べられないので、前の版の印（previousSha）を返し、呼ぶ側が、置いた中身の印と比べる。
 * Web のアプリの版は、組み立ての結果（X-Github-Build）でしか足せない（無い時は、400 と bad_build）。組み立てたコミットが前と同じ時も unchanged
 */
async function checkLatestSource(placeId: string, request: Request, env: Env, upload: Upload): Promise<(VersionSource & { previousSha: string }) | null | Response> {
  const named = namedSource(request)
  if (!named) return null
  // GitHub へ確かめに行く前に、この場の出どころかを見る（ほかの出どころを添えた送りで、GitHub を読みに行かないように）
  const last = await env.DB.prepare(
    'SELECT github_repo, github_branch, github_path, github_sha, github_commit, github_screen FROM versions WHERE place_id = ? AND github_repo IS NOT NULL ORDER BY number DESC LIMIT 1',
  )
    .bind(placeId)
    .first<{ github_repo: string; github_branch: string; github_path: string; github_sha: string; github_commit: string | null; github_screen: string | null }>()
  if (!last || last.github_repo !== named.repo || last.github_branch !== named.branch || last.github_path !== named.path) return refuse(400, 'bad_source')
  // 移った先の画面のタブは、その画面の path も同じでないといけない（決まり「移った先の画面」。そのタブだけに版を足す）
  if ((last.github_screen ?? null) !== (named.screen ?? null)) return refuse(400, 'bad_source')
  if (last.github_commit && request.headers.get('X-Github-Build') === null) return refuse(400, 'bad_build')
  const source = await checkNamedSource(request, env, upload)
  if (source === null || source instanceof Response) return source
  if (source.commit && source.commit === last.github_commit) return refuse(409, 'unchanged')
  if (!source.bundled && last.github_sha === source.sha) return refuse(409, 'unchanged')
  return { ...source, previousSha: last.github_sha }
}

/** 版を足す時に、一緒に解決にする気づき。numbers は気づきの番号、base は、見比べた時のいちばん新しい版の番号 */
type Solve = { numbers: number[]; base: number }

/**
 * 解決にする気づきを読む（決まり「解決」）。版が増えるのは解決の時だけなので、1つも無い時は断る。
 * X-Solve は、気づきの番号を「,」でつないだ物。X-Base-Version は、前の画面にした版の番号
 */
function readSolve(request: Request): Solve | Response {
  const solve = (request.headers.get('X-Solve') ?? '').trim()
  if (!solve) return refuse(400, 'no_solve')
  const base = (request.headers.get('X-Base-Version') ?? '').trim()
  if (!/^[1-9][0-9]{0,8}(,[1-9][0-9]{0,8}){0,999}$/.test(solve) || !/^[1-9][0-9]{0,8}$/.test(base)) return refuse(400, 'bad_solve')
  return { numbers: [...new Set(solve.split(',').map(Number))], base: Number(base) }
}

/** 解決にできるかを確かめる。前の画面にした版がもう古い時と、ほかの人が先に解決にした時は、409 と stale_version */
async function refuseSolve(env: Env, placeId: string, solve: Solve, latest: number): Promise<Response | null> {
  if (latest !== solve.base) return refuse(409, 'stale_version')
  const solvable = await checkSolvable(env, placeId, solve.numbers)
  if (solvable === 'unknown') return refuse(400, 'bad_solve')
  return solvable === 'solved' ? refuse(409, 'stale_version') : null
}

/**
 * 解決にする: 修正後の画面を新しい版にして、選んだ気づきを解決にする。POST /api/places/:placeId/versions
 * （送り方は readUpload と readSolve）（決まり「解決」「版」）。
 * 版の番号は、足した順に、1 から。ファイルの置き場所は、版の番号ではなく、毎回ちがう名前にする（同時に足された時のため）。
 * 解決していない残りの気づきは、新しい版に付いてくる（決まり「気づきが付いてくる」）。
 * 版、解決、付いてきた気づき、変更の履歴は、1つのまとまり（batch）で入れる（版だけが増えて、気づきが解決にならない形を残さない）。
 * 決めている間に、ほかの人が気づきを置いたり解決にしたりした時は、版を入れずに、決め直す。
 * defer を渡すと、Discord への知らせは、返事を返した後に出す（解決にした人を、待たせないように）
 */
export async function addVersion(placeId: string, request: Request, env: Env, defer?: (work: Promise<unknown>) => void): Promise<Response> {
  const place = await env.DB.prepare('SELECT id FROM places WHERE id = ?').bind(placeId).first()
  if (!place) return refuse(404, 'not_found')
  const upload = readUpload(request)
  if (upload instanceof Response) return upload
  const solve = readSolve(request)
  if (solve instanceof Response) return solve
  // 出どころを添えた時は、「最新を取り込む」（決まり「最新を取り込む」）。端末のファイルの時は null
  const source = await checkLatestSource(placeId, request, env, upload)
  if (source instanceof Response) return source
  const layout = await takeLayout(upload)
  if (layout instanceof Response) return layout
  // GitHub の出どころが無い、移った先の画面のタブは、HTML の版の時だけ、画面の path と元のタブを引き継ぐ（画像は引き継がない）
  const screenTab = source === null && upload.isHtml ? await screenTabOf(env, placeId) : null
  // ファイルを置く前に、解決にできるかを確かめる（できない時に、大きいファイルを置いて片付ける事にならないように）
  const newest = await env.DB.prepare('SELECT MAX(number) AS number FROM versions WHERE place_id = ?').bind(placeId).first<{ number: number }>()
  const early = await refuseSolve(env, placeId, solve, newest?.number ?? 0)
  if (early) return early
  // 中身が GitHub の側のファイルと同じかは、R2 へ流しながら測る
  const matching = source ? matchSource(upload, source, withLength) : null

  const key = `places/${placeId}/files/${newPlaceId()}`
  const now = new Date().toISOString()
  const refused = await putUpload(env, key, upload)
  if (refused) return refused
  if (source && matching) {
    const sha = await matching
    // Kotlin は、まとめ直した物が前と同じ時に、版を増やさない
    if (sha === null || (source.bundled && sha === source.previousSha)) {
      await env.FILES.delete(key)
      // Kotlin は比べる相手が無いので、null は、測れなかった時だけ
      if (sha === null && source.bundled) throw new Error('版の印を測れなかった')
      if (sha !== null) return refuse(409, 'unchanged')
      return source.commit ? refuse(400, 'bad_build') : refuse(409, 'github_changed')
    }
    source.sha = sha
  }
  const kind = source ? 'latest_imported' : 'version_added'
  let number: number
  try {
    for (let attempt = 1; ; attempt++) {
      const prev = await env.DB.prepare('SELECT number, kind, layout FROM versions WHERE place_id = ? ORDER BY number DESC LIMIT 1')
        .bind(placeId)
        .first<{ number: number; kind: string; layout: string | null }>()
      if (!prev) throw new Error('版が無い場')
      const next = prev.number + 1
      // 決める前の、気づきの様子。表に入れる時に、これと同じかを、版を入れる文の中で確かめる
      const state = await env.DB.prepare(`SELECT (${NOTICE_STATE_SQL}) AS state`).bind(placeId).first<{ state: string }>()
      const late = await refuseSolve(env, placeId, solve, prev.number)
      if (late) {
        await env.FILES.delete(key)
        return late
      }
      const follows = await followStatements(
        env,
        placeId,
        { number: prev.number, kind: prev.kind, layout: parseLayout(prev.layout) },
        { number: next, kind: upload.isHtml ? 'html' : 'image', layout },
        solve.numbers,
      )
      try {
        // 気づきの様子が変わっていた時は、版を入れない（解決と履歴の文は、この版が入った時だけ変える。
        // 付いてきた気づきの文は、版が無いので、外のキーで失敗し、まとまりごと戻る）
        const [inserted] = await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO versions (place_id, number, ${VERSION_COLUMNS})
             SELECT ?, ?, ${VERSION_MARKS} WHERE (${NOTICE_STATE_SQL}) = ?`,
          ).bind(placeId, next, ...versionValues(upload, key, now, layout, source, screenTab), placeId, state?.state ?? ''),
          ...follows,
          solveStatement(env, placeId, solve.numbers, next, upload.createdBy, key),
          // 変更の履歴（決まり「変更の履歴」）。「直した画面を足した」か「最新を取り込んだ」と、気づきごとの「解決した」
          historyStatementIfVersion(env, placeId, { kind, version: next, at: now, by: upload.createdBy }, next, key),
          ...solve.numbers.map((notice) => historyStatementIfVersion(env, placeId, { kind: 'solved', notice, at: now, by: upload.createdBy }, next, key)),
        ])
        if (inserted.meta.changes === 1) {
          number = next
          break
        }
        if (attempt >= 5) throw new Error('気づきの様子が変わり続け、版を足せなかった')
      } catch (error) {
        // ほかの人が、同じ番号の版を先に足していた時と、気づきの様子が変わった時は、決め直す
        const taken = await env.DB.prepare('SELECT 1 AS taken FROM versions WHERE place_id = ? AND number = ?').bind(placeId, next).first()
        const after = await env.DB.prepare(`SELECT (${NOTICE_STATE_SQL}) AS state`).bind(placeId).first<{ state: string }>()
        if ((!taken && after?.state === state?.state) || attempt >= 5) throw error
      }
    }
  } catch (error) {
    // 途中で失敗した時は、置いたファイルを片付ける（版ができていない形に戻す）
    await env.FILES.delete(key)
    throw error
  }
  // 版が増えた知らせと、気づきごとの「解決した」知らせ（決まり「Discord への知らせ」）
  const notify = async () => {
    await notifyDiscord(env, request, placeId, { kind, by: upload.createdBy, version: number })
    for (const notice of solve.numbers) await notifyDiscord(env, request, placeId, { kind: 'solved', by: upload.createdBy, notice })
  }
  if (defer) defer(notify())
  else await notify()
  return Response.json({ number }, { status: 201 })
}

type VersionRow = {
  number: number
  kind: string
  file_name: string
  created_at: string
  created_by: string
  html_width: string | null
  github_repo: string | null
  github_branch: string | null
  github_path: string | null
  github_commit: string | null
  github_screen: string | null
  screen_origin: string | null
}

/** 場を読む。GET /api/places/:placeId */
// 合言葉と、場の数の受け口に送る本文の上限（どちらも短い JSON なので、小さくてよい）
const MAX_OPEN_BYTES = 1024

/** 短い JSON の本文を読む。読めない時は、断る返事（bad は、形が違う時の語） */
async function readSmallJson(request: Request, bad: string): Promise<{ value: unknown } | Response> {
  const size = Number(request.headers.get('Content-Length') ?? '')
  if (!Number.isInteger(size) || size <= 0) return refuse(400, bad)
  if (size > MAX_OPEN_BYTES) return refuse(413, 'too_large')
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_OPEN_BYTES) return refuse(413, 'too_large')
  try {
    return { value: JSON.parse(new TextDecoder().decode(body)) as unknown }
  } catch {
    return refuse(400, bad)
  }
}

/**
 * 合言葉で場を開く（決まり「途中の場を開く」）。本文は JSON の `{ password }`。その合言葉の場の番号 `{ placeId }` を返す。
 * その合言葉の場が無い時と、合言葉の形でない時は、どちらも 404 と not_found（違いを返さない）
 */
export async function openPlace(request: Request, env: Env): Promise<Response> {
  const read = await readSmallJson(request, 'bad_password')
  if (read instanceof Response) return read
  const sent = (read.value as { password?: unknown } | null)?.password
  if (typeof sent !== 'string') return refuse(400, 'bad_password')
  const password = normalizePassword(sent)
  if (!password) return refuse(404, 'not_found')
  const place = await env.DB.prepare('SELECT id FROM places WHERE password = ?').bind(password).first<{ id: string }>()
  if (!place) return refuse(404, 'not_found')
  return Response.json({ placeId: place.id })
}

export async function getPlace(placeId: string, env: Env): Promise<Response> {
  const place = await env.DB.prepare('SELECT id, created_at, created_by, password, COALESCE(group_id, id) AS root FROM places WHERE id = ?')
    .bind(placeId)
    .first<{ id: string; created_at: string; created_by: string; password: string | null; root: string }>()
  if (!place) return refuse(404, 'not_found')

  const versions = await env.DB.prepare(
    'SELECT number, kind, file_name, created_at, created_by, html_width, github_repo, github_branch, github_path, github_commit, github_screen, screen_origin FROM versions WHERE place_id = ? ORDER BY number',
  )
    .bind(placeId)
    .all<VersionRow>()
  const notices = await listNotices(placeId, env)
  const tabs = await listTabs(place.root, env)

  return Response.json({
    id: place.id,
    createdAt: place.created_at,
    createdBy: place.created_by,
    // 合言葉（決まり「場の URL と合言葉」）。合言葉を足す前に作った場は null
    password: place.password,
    versions: versions.results.map((version) => ({
      number: version.number,
      kind: version.kind,
      fileName: version.file_name,
      fileUrl: `/api/places/${encodeURIComponent(place.id)}/versions/${version.number}/file`,
      createdAt: version.created_at,
      createdBy: version.created_by,
      // HTML の版だけに付く
      ...(version.html_width ? { htmlWidth: version.html_width } : {}),
      // GitHub から取り込んだ版だけに付く（決まり「版の出どころ」）。取り込んだ時刻は createdAt
      ...(version.github_repo && version.github_branch && version.github_path
        ? { github: { repo: version.github_repo, branch: version.github_branch, path: version.github_path, ...(version.github_commit ? { webApp: true } : {}), ...(version.github_screen ? { screen: version.github_screen } : {}) } }
        : {}),
      // GitHub の出どころが無い、移った先の画面のタブの版だけに付く、画面の path（決まり「移った先の画面」）
      ...(!version.github_repo && version.github_screen ? { screen: version.github_screen } : {}),
    })),
    notices,
    // つながった場ごとのタブ（決まり「タブ」）。作った順。「＋」を使っていない場では、その場の1つだけ
    tabs,
  })
}

// 一度に数える場の上限（端末が覚えるのは 20 個まで）
const MAX_COUNT_PLACES = 20

/**
 * いくつもの場の数を、まとめて返す（決まり「前に入った場」）。本文は JSON の `{ placeIds }`（20個まで）。
 * 返事は `{ places: [{ placeId, open, lit }] }`。無い場は、載せない。何も書き残さない（誰がどの場を見たかを、持たない）
 */
export async function countPlaces(request: Request, env: Env): Promise<Response> {
  const read = await readSmallJson(request, 'bad_places')
  if (read instanceof Response) return read
  const placeIds = (read.value as { placeIds?: unknown } | null)?.placeIds
  if (!Array.isArray(placeIds) || placeIds.length > MAX_COUNT_PLACES || !placeIds.every((id): id is string => typeof id === 'string')) {
    return refuse(400, 'bad_places')
  }
  if (placeIds.length === 0) return Response.json({ places: [] })
  const rows = await env.DB.prepare(
    `SELECT p.id,
       (SELECT COUNT(*) FROM notices n WHERE n.place_id = p.id AND n.withdrawn_by IS NULL AND n.${UNRESOLVED_NOTICE_SQL}) AS open,
       (SELECT COUNT(*) FROM notices n WHERE n.place_id = p.id AND n.withdrawn_by IS NULL AND NOT n.${UNRESOLVED_NOTICE_SQL}) AS lit
     FROM places p WHERE p.id IN (${placeIds.map(() => '?').join(', ')})`,
  )
    .bind(...placeIds)
    .all<{ id: string; open: number; lit: number }>()
  return Response.json({ places: rows.results.map((row) => ({ placeId: row.id, open: row.open, lit: row.lit })) })
}

/**
 * 解決していない気づきの式（notices の行に対して）。7版の仮の答えで、「直す!」が付いた気づき（列 lit が 1）を、解決した物として扱う
 * （仕様書「まだ決めていないこと」の「7版より前に作った場の気づき」）
 */
export const UNRESOLVED_NOTICE_SQL = 'lit = 0'

/**
 * つながった場の、タブの並び（決まり「タブ」）。root は、つながりの最初の場。どの場から読んでも、同じ並び（作った順）。
 * 名前は、その場の1つ目の版のファイルの名前。open は、解決していない気づきの数
 */
async function listTabs(root: string, env: Env): Promise<{ placeId: string; fileName: string; open: number; app?: { repo: string; branch: string; path: string }; screen?: string; screenOf?: string }[]> {
  const rows = await env.DB.prepare(
    `SELECT p.id, v.file_name, v.github_repo, v.github_branch, v.github_path, v.github_commit, v.github_screen, v.screen_origin, (SELECT COUNT(*) FROM notices n WHERE n.place_id = p.id AND n.withdrawn_by IS NULL AND n.${UNRESOLVED_NOTICE_SQL}) AS open
     FROM places p JOIN versions v ON v.place_id = p.id AND v.number = 1
     WHERE p.id = ?1 OR p.group_id = ?1
     ORDER BY p.created_at, p.rowid`,
  )
    .bind(root)
    .all<{
      id: string
      file_name: string
      open: number
      github_repo: string | null
      github_branch: string | null
      github_path: string | null
      github_commit: string | null
      github_screen: string | null
      screen_origin: string | null
    }>()
  return rows.results.map((row) => ({
    placeId: row.id,
    fileName: row.file_name,
    open: row.open,
    // Web のアプリの版のタブだけに付く。app は同じアプリ（リポジトリ・ブランチ・フォルダ）の見分け、screen は移った先の画面の path（決まり「移った先の画面」）
    ...(row.github_commit && row.github_repo && row.github_branch && row.github_path ? { app: { repo: row.github_repo, branch: row.github_branch, path: row.github_path } } : {}),
    ...(row.github_screen ? { screen: row.github_screen } : {}),
    // GitHub の出どころが無い、移った先の画面のタブだけ。元のタブ（最初の画面のタブ）の場の番号。同じアプリの見分け（Kotlin の版と、ふつうの HTML の版）
    ...(row.screen_origin ? { screenOf: row.screen_origin } : {}),
  }))
}

/** 版のファイルを返す。GET /api/places/:placeId/versions/:number/file */
export async function getVersionFile(placeId: string, versionNumber: number, env: Env): Promise<Response> {
  const version = await env.DB.prepare('SELECT content_type, file_key FROM versions WHERE place_id = ? AND number = ?')
    .bind(placeId, versionNumber)
    .first<{ content_type: string; file_key: string }>()
  if (!version) return refuse(404, 'not_found')

  const file = await env.FILES.get(version.file_key)
  if (!file) return refuse(404, 'not_found')

  const isHtml = version.content_type === HTML_TYPE
  // HTML は、文字コードの書き込みがあればそれに従い、無ければ UTF-8 として読ませる
  const head = isHtml ? await env.FILES.get(version.file_key, { range: { offset: 0, length: HTML_HEAD_BYTES } }) : null
  const contentType = head ? htmlContentType(new Uint8Array(await head.arrayBuffer())) : version.content_type
  return new Response(file.body, {
    headers: {
      'Content-Type': contentType,
      // HTML は、ほかの人が作った物なので、閉じた所（このサイトとは別の、名前の無い場所）で動かす。
      // このサイトの名前や、端末が覚えた物を、HTML の中から読めないようにする。直に開いた時も同じ
      ...(isHtml ? { 'Content-Security-Policy': 'sandbox allow-scripts' } : {}),
      'Content-Length': String(file.size),
      // 版の中身は、後から変わらない。場の URL を知っている人の端末にだけ、覚えさせる
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
