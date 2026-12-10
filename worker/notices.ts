import { type Line, MAX_NOTICE_BYTES, checkNotice } from '../shared/notices.ts'
import { MAX_NAME_LENGTH, readHeader, refuse } from './requests.ts'

// 気づきを、D1（表）に置く・読む（決まり「気づきの置き方」）。

/** 画面へ返す、気づき1つの形 */
export type NoticeData = {
  number: number
  versionNumber: number
  lines: Line[]
  word: string
  createdAt: string
  createdBy: string
  /** 明かりが点いているか（決まり「明かり」）。置いたばかりの気づきは false */
  lit: boolean
}

type NoticeRow = {
  number: number
  version_number: number
  lines: string
  word: string
  created_at: string
  created_by: string
  lit: number
}

/** 気づきを読む時の列 */
const NOTICE_COLUMNS = 'number, version_number, lines, word, created_at, created_by, lit'

const toData = (row: NoticeRow): NoticeData => ({
  number: row.number,
  versionNumber: row.version_number,
  lines: JSON.parse(row.lines) as Line[],
  word: row.word,
  createdAt: row.created_at,
  createdBy: row.created_by,
  lit: row.lit === 1,
})

/**
 * 気づきを置く。POST /api/places/:placeId/notices
 * 本文は JSON（{ lines, word, versionNumber }）。versionNumber は、描いた版（無くてもよい）。X-Name は、置く人の名前（encodeURIComponent した物）。
 * 置くのは、その場の、いちばん新しい版。番号は、その場で置いた順に 1 から。
 */
export async function placeNotice(placeId: string, request: Request, env: Env): Promise<Response> {
  const createdBy = readHeader(request, 'X-Name')
  if (!createdBy) return refuse(400, 'no_name')
  if ([...createdBy].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  // 大きさが分からない送り方は、読む前に断る（大きい物を、全部読んでから断る事にならないように）
  const size = Number(request.headers.get('Content-Length') ?? '')
  if (!Number.isInteger(size) || size <= 0) return refuse(400, 'bad_notice')
  if (size > MAX_NOTICE_BYTES) return refuse(413, 'too_large')
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_NOTICE_BYTES) return refuse(413, 'too_large')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return refuse(400, 'bad_notice')
  }
  const checked = checkNotice(value)
  if (!checked.ok) return refuse(400, checked.error)

  // 描いた版（versionNumber）。送られた時は、それがまだ、いちばん新しい版の時だけ置く（決まり「直した画面」）
  const { versionNumber } = value as { versionNumber?: unknown }
  if (versionNumber !== undefined && !(Number.isInteger(versionNumber) && (versionNumber as number) > 0)) return refuse(400, 'bad_notice')

  const latest = await env.DB.prepare('SELECT MAX(number) AS number FROM versions WHERE place_id = ?')
    .bind(placeId)
    .first<{ number: number | null }>()
  if (latest?.number == null) return refuse(404, 'not_found')
  const drawnOn = (versionNumber as number | undefined) ?? latest.number

  // 番号は、表に書く時に決める（同時に置かれても、同じ番号にならないように、1つの文で書く）。
  // 描いた版が、書く時にもまだ、いちばん新しい版かも、同じ文で確かめる（その間にほかの人が版を足したら、書かない）
  const row = await env.DB.prepare(
    `INSERT INTO notices (place_id, number, version_number, lines, word, created_at, created_by)
     SELECT ?, (SELECT COALESCE(MAX(number), 0) + 1 FROM notices WHERE place_id = ?), ?, ?, ?, ?, ?
     WHERE (SELECT MAX(number) FROM versions WHERE place_id = ?) = ?
     RETURNING ${NOTICE_COLUMNS}`,
  )
    .bind(placeId, placeId, drawnOn, JSON.stringify(checked.notice.lines), checked.notice.word, new Date().toISOString(), createdBy, placeId, drawnOn)
    .first<NoticeRow>()
  // 描いた後に、新しい版が足された
  if (!row) return refuse(409, 'stale_version')
  return Response.json(toData(row), { status: 201 })
}

/** 場の、全部の気づきを、番号の順に読む */
export async function listNotices(placeId: string, env: Env): Promise<NoticeData[]> {
  const rows = await env.DB.prepare(`SELECT ${NOTICE_COLUMNS} FROM notices WHERE place_id = ? ORDER BY number`)
    .bind(placeId)
    .all<NoticeRow>()
  return rows.results.map(toData)
}

/** 明かりを変える時に送る物の大きさの上限（{ "lit": true } だけなので、小さくてよい） */
const MAX_LIGHT_BYTES = 1_000

/**
 * 明かりを点ける・消す（決まり「明かり」）。PUT /api/places/:placeId/notices/:number/light
 * 本文は JSON（{ lit: true か false }）。X-Name は、点ける・消す人の名前（encodeURIComponent した物）。
 * その場を開ける人なら、誰でも、点けることも消すこともできる（気づきを置いた人でなくてよい）。
 * 道具は、解決したかどうかを確かめない（答えが無くても点く）。変えた後の気づきが返る。
 */
export async function setLight(placeId: string, noticeNumber: number, request: Request, env: Env): Promise<Response> {
  const name = readHeader(request, 'X-Name')
  if (!name) return refuse(400, 'no_name')
  if ([...name].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_LIGHT_BYTES) return refuse(413, 'too_large')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return refuse(400, 'bad_light')
  }
  const lit = typeof value === 'object' && value !== null ? (value as { lit?: unknown }).lit : undefined
  if (typeof lit !== 'boolean') return refuse(400, 'bad_light')

  const row = await env.DB.prepare(`UPDATE notices SET lit = ? WHERE place_id = ? AND number = ? RETURNING ${NOTICE_COLUMNS}`)
    .bind(lit ? 1 : 0, placeId, noticeNumber)
    .first<NoticeRow>()
  if (!row) return refuse(404, 'not_found')
  return Response.json(toData(row))
}
