import { HTML_HEAD_BYTES, HTML_TYPE, IMAGE_HEAD_BYTES, IMAGE_TYPES, MAX_FILE_BYTES, htmlContentType, imageTypeOf, isHtmlWidth } from '../shared/files.ts'
import { isDiscordWebhook } from '../shared/discord.ts'
import { notifyDiscord } from './discord.ts'
import { listNotices } from './notices.ts'
import { MAX_NAME_LENGTH, readHeader, refuse } from './requests.ts'

// 場と版を、D1（表）と R2（ファイル）に置く・読む。

/** 場の番号。推測しにくい、英数字16文字 */
export function newPlaceId(): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789'
  // 36 で割り切れる 252 より小さい値だけを使う（文字の出やすさを、そろえるため）
  const out: string[] = []
  while (out.length < 16) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < 252 && out.length < 16) out.push(letters[byte % 36])
    }
  }
  return out.join('')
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
}

/**
 * 送られてきたファイルと名前を確かめる。断る時は、返事（Response）を返す。
 * 本文は、ファイルそのもの。Content-Type は、ファイルの種類。
 * X-File-Name は、選んだ物の名前。X-Name は、送る人の名前（どちらも encodeURIComponent した物）。
 * HTML の時は、X-Html-Width に、出る幅（phone か pc）を入れる（決まり「HTML の置き方」）。
 */
function readUpload(request: Request): Upload | Response {
  const createdBy = readHeader(request, 'X-Name')
  if (!createdBy) return refuse(400, 'no_name')
  // 文字の数は、見た目の1文字に近い数え方（絵文字を2と数えない）。名前を入れる画面で入れられる名前は、必ず通る
  if ([...createdBy].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  const size = Number(request.headers.get('Content-Length') ?? '')
  if (!request.body || !Number.isInteger(size) || size <= 0) return refuse(400, 'no_file')
  if (size > MAX_FILE_BYTES) return refuse(413, 'too_large')

  const contentType = (request.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase()
  const isHtml = contentType === HTML_TYPE
  if (!isHtml && !IMAGE_TYPES.includes(contentType)) return refuse(415, 'unsupported_type')
  const htmlWidth = (request.headers.get('X-Html-Width') ?? '').trim()
  if (isHtml && !isHtmlWidth(htmlWidth)) return refuse(400, 'no_html_width')

  const fileName = readHeader(request, 'X-File-Name').slice(0, 255)
  if (!fileName) return refuse(400, 'no_file')
  return { body: request.body, createdBy, size, contentType, isHtml, htmlWidth: isHtml ? htmlWidth : null, fileName }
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

/** 版の表に入れる値（場の番号と版の番号の後ろ） */
function versionValues(upload: Upload, key: string, now: string) {
  return [upload.isHtml ? 'html' : 'image', upload.contentType, key, upload.fileName, upload.size, now, upload.createdBy, upload.htmlWidth] as const
}

/** 場を作る。POST /api/places（送り方は readUpload） */
export async function createPlace(request: Request, env: Env): Promise<Response> {
  const upload = readUpload(request)
  if (upload instanceof Response) return upload
  // Discord の知らせ先（決まり「Discord への知らせ」）。入れていない時は、空。形が違う時は、断る
  const discord = readHeader(request, 'X-Discord-Webhook')
  if (discord && !isDiscordWebhook(discord)) return refuse(400, 'bad_discord')

  const placeId = newPlaceId()
  const key = fileKey(placeId, 1)
  const now = new Date().toISOString()

  const refused = await putUpload(env, key, upload)
  if (refused) return refused
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO places (id, created_at, created_by, discord_webhook) VALUES (?, ?, ?, ?)').bind(placeId, now, upload.createdBy, discord || null),
      env.DB.prepare(
        'INSERT INTO versions (place_id, number, kind, content_type, file_key, file_name, size, created_at, created_by, html_width) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(placeId, ...versionValues(upload, key, now)),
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
 * 直した画面を、新しい版として足す。POST /api/places/:placeId/versions（送り方は readUpload）（決まり「直した画面」）。
 * 版の番号は、足した順に、1 から。番号は表に入れる時に決めるので、ほかの人と同時に足しても、ぶつからない。
 * そのため、ファイルの置き場所は、版の番号ではなく、毎回ちがう名前にする
 */
export async function addVersion(placeId: string, request: Request, env: Env): Promise<Response> {
  const place = await env.DB.prepare('SELECT id FROM places WHERE id = ?').bind(placeId).first()
  if (!place) return refuse(404, 'not_found')
  const upload = readUpload(request)
  if (upload instanceof Response) return upload

  const key = `places/${placeId}/files/${newPlaceId()}`
  const now = new Date().toISOString()
  const refused = await putUpload(env, key, upload)
  if (refused) return refused
  let number: number
  try {
    const added = await env.DB.prepare(
      `INSERT INTO versions (place_id, number, kind, content_type, file_key, file_name, size, created_at, created_by, html_width)
       VALUES (?, (SELECT COALESCE(MAX(number), 0) + 1 FROM versions WHERE place_id = ?), ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING number`,
    )
      .bind(placeId, placeId, ...versionValues(upload, key, now))
      .first<{ number: number }>()
    if (!added) throw new Error('版を足せなかった')
    number = added.number
  } catch (error) {
    // 途中で失敗した時は、置いたファイルを片付ける（版ができていない形に戻す）
    await env.FILES.delete(key)
    throw error
  }
  await notifyDiscord(env, request, placeId, { kind: 'version_added', by: upload.createdBy, version: number })
  return Response.json({ number }, { status: 201 })
}

type VersionRow = {
  number: number
  kind: string
  file_name: string
  created_at: string
  created_by: string
  html_width: string | null
}

/** 場を読む。GET /api/places/:placeId */
export async function getPlace(placeId: string, env: Env): Promise<Response> {
  const place = await env.DB.prepare('SELECT id, created_at, created_by FROM places WHERE id = ?')
    .bind(placeId)
    .first<{ id: string; created_at: string; created_by: string }>()
  if (!place) return refuse(404, 'not_found')

  const versions = await env.DB.prepare(
    'SELECT number, kind, file_name, created_at, created_by, html_width FROM versions WHERE place_id = ? ORDER BY number',
  )
    .bind(placeId)
    .all<VersionRow>()
  const notices = await listNotices(placeId, env)

  return Response.json({
    id: place.id,
    createdAt: place.created_at,
    createdBy: place.created_by,
    versions: versions.results.map((version) => ({
      number: version.number,
      kind: version.kind,
      fileName: version.file_name,
      fileUrl: `/api/places/${encodeURIComponent(place.id)}/versions/${version.number}/file`,
      createdAt: version.created_at,
      createdBy: version.created_by,
      // HTML の版だけに付く
      ...(version.html_width ? { htmlWidth: version.html_width } : {}),
    })),
    notices,
  })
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
