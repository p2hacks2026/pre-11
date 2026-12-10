import { HTML_HEAD_BYTES, HTML_TYPE, IMAGE_HEAD_BYTES, IMAGE_TYPES, MAX_FILE_BYTES, htmlContentType, imageTypeOf, isHtmlWidth } from '../shared/files.ts'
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

/**
 * 場を作る。POST /api/places
 * 本文は、ファイルそのもの。Content-Type は、ファイルの種類。
 * X-File-Name は、選んだ物の名前。X-Name は、作る人の名前（どちらも encodeURIComponent した物）。
 * HTML の時は、X-Html-Width に、出る幅（phone か pc）を入れる（決まり「HTML の置き方」）。
 */
export async function createPlace(request: Request, env: Env): Promise<Response> {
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

  const placeId = newPlaceId()
  const key = fileKey(placeId, 1)
  const now = new Date().toISOString()

  // ファイルは、溜めずに、そのまま R2 へ流す（大きいファイルで、Worker の記憶を使い切らないように）
  await env.FILES.put(key, request.body, { httpMetadata: { contentType } })
  try {
    // 画像は、名乗った種類と、中身が合うかを見る（名前だけ .png にした、画像でない物を、版にしないため）。
    // HTML は、ほかのファイルを読む物も、崩れていても、断らずにそのまま置く（決まり「HTML の置き方」）
    if (!isHtml) {
      const head = await env.FILES.get(key, { range: { offset: 0, length: IMAGE_HEAD_BYTES } })
      const actualType = head ? imageTypeOf(new Uint8Array(await head.arrayBuffer())) : null
      if (actualType !== contentType) {
        await env.FILES.delete(key)
        return refuse(415, 'unsupported_type')
      }
    }
    await env.DB.batch([
      env.DB.prepare('INSERT INTO places (id, created_at, created_by) VALUES (?, ?, ?)').bind(placeId, now, createdBy),
      env.DB.prepare(
        'INSERT INTO versions (place_id, number, kind, content_type, file_key, file_name, size, created_at, created_by, html_width) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).bind(placeId, isHtml ? 'html' : 'image', contentType, key, fileName, size, now, createdBy, isHtml ? htmlWidth : null),
    ])
  } catch (error) {
    // 途中で失敗した時は、置いたファイルを片付ける（場も版も、できていない形に戻す）
    await env.FILES.delete(key)
    throw error
  }
  return Response.json({ placeId }, { status: 201 })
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
