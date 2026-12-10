import { type Line, MAX_NOTICE_BYTES, checkAnswer, checkNotice } from '../shared/notices.ts'
import { recordHistory } from './history.ts'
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
  /** 「!」の数（決まり「「!」を足す」）。置いた時に付く「!」を 1 と数え、足された数を足す */
  bangs: number
  /** その気づきに付いた答え（決まり「答え」）。置いた順 */
  answers: AnswerData[]
}

/** 画面へ返す、答え1つの形。versionNumber は、線を描いた版。lines は、線が無い時は [] */
export type AnswerData = {
  number: number
  versionNumber: number
  lines: Line[]
  word: string
  createdAt: string
  createdBy: string
}

type AnswerRow = {
  notice_number: number
  number: number
  version_number: number
  lines: string
  word: string
  created_at: string
  created_by: string
}

const toAnswer = (row: AnswerRow): AnswerData => ({
  number: row.number,
  versionNumber: row.version_number,
  lines: JSON.parse(row.lines) as Line[],
  word: row.word,
  createdAt: row.created_at,
  createdBy: row.created_by,
})

/** 答えを読む時の列 */
const ANSWER_COLUMNS = 'notice_number, number, version_number, lines, word, created_at, created_by'

type NoticeRow = {
  number: number
  version_number: number
  lines: string
  word: string
  created_at: string
  created_by: string
  lit: number
  /** 足された「!」の数（置いた時の「!」は入らない）。置いたばかりの時は、無い */
  added_bangs?: number
}

/** 気づきを読む時の列 */
const NOTICE_COLUMNS = 'number, version_number, lines, word, created_at, created_by, lit'

/** 気づきを、足された「!」の数と一緒に読む時の列（SELECT で使う） */
const NOTICE_COLUMNS_WITH_BANGS = `${NOTICE_COLUMNS},
  (SELECT COUNT(*) FROM bangs WHERE bangs.place_id = notices.place_id AND bangs.notice_number = notices.number) AS added_bangs`

const toData = (row: NoticeRow, answers: AnswerData[] = []): NoticeData => ({
  number: row.number,
  versionNumber: row.version_number,
  lines: JSON.parse(row.lines) as Line[],
  word: row.word,
  createdAt: row.created_at,
  createdBy: row.created_by,
  lit: row.lit === 1,
  bangs: 1 + (row.added_bangs ?? 0),
  answers,
})

/** 気づきを1つ、足された「!」の数と、答えと一緒に読む。無い時は null */
async function readNotice(placeId: string, noticeNumber: number, env: Env): Promise<NoticeData | null> {
  const row = await env.DB.prepare(`SELECT ${NOTICE_COLUMNS_WITH_BANGS} FROM notices WHERE place_id = ? AND number = ?`)
    .bind(placeId, noticeNumber)
    .first<NoticeRow>()
  if (!row) return null
  const answers = await env.DB.prepare(`SELECT ${ANSWER_COLUMNS} FROM answers WHERE place_id = ? AND notice_number = ? ORDER BY number`)
    .bind(placeId, noticeNumber)
    .all<AnswerRow>()
  return toData(row, answers.results.map(toAnswer))
}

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
  // 変更の履歴に「気づきを置いた」を残す（決まり「変更の履歴」）
  await recordHistory(env, placeId, { kind: 'notice_placed', notice: row.number, at: row.created_at, by: row.created_by })
  return Response.json(toData(row), { status: 201 })
}

/** 場の、全部の気づきを、番号の順に読む */
export async function listNotices(placeId: string, env: Env): Promise<NoticeData[]> {
  const rows = await env.DB.prepare(`SELECT ${NOTICE_COLUMNS_WITH_BANGS} FROM notices WHERE place_id = ? ORDER BY number`)
    .bind(placeId)
    .all<NoticeRow>()
  // 答えは、場の全部を1回で読んで、気づきごとに分ける
  const answers = await env.DB.prepare(`SELECT ${ANSWER_COLUMNS} FROM answers WHERE place_id = ? ORDER BY notice_number, number`)
    .bind(placeId)
    .all<AnswerRow>()
  const byNotice = new Map<number, AnswerData[]>()
  for (const row of answers.results) {
    const list = byNotice.get(row.notice_number) ?? []
    list.push(toAnswer(row))
    byNotice.set(row.notice_number, list)
  }
  return rows.results.map((row) => toData(row, byNotice.get(row.number)))
}

/**
 * 答えを置く（決まり「答え」）。POST /api/places/:placeId/notices/:number/answers
 * 本文は JSON（{ lines, word }）。線か一言のどちらかがあれば置ける。X-Name は、置く人の名前（encodeURIComponent した物）。
 * 線は、その気づきが出ている、いちばん新しい版に描いた物として置く（いまは、気づきを置いた版。新しい版に付いてくるのは、決まり「気づきが付いてくる」）。
 * 番号は、その気づきで置いた順に 1 から。答えを足した後の気づきが返る。
 */
export async function placeAnswer(placeId: string, noticeNumber: number, request: Request, env: Env): Promise<Response> {
  const createdBy = readHeader(request, 'X-Name')
  if (!createdBy) return refuse(400, 'no_name')
  if ([...createdBy].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  // 大きさが分からない送り方は、読む前に断る（気づきを置く時と同じ）
  const size = Number(request.headers.get('Content-Length') ?? '')
  if (!Number.isInteger(size) || size <= 0) return refuse(400, 'bad_answer')
  if (size > MAX_NOTICE_BYTES) return refuse(413, 'too_large')
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_NOTICE_BYTES) return refuse(413, 'too_large')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return refuse(400, 'bad_answer')
  }
  const checked = checkAnswer(value)
  if (!checked.ok) return refuse(400, checked.error)

  const now = new Date().toISOString()
  // 番号は、表に書く時に決める（同時に置かれても、同じ番号にならないように、1つの文で書く）。気づきが無い時は、書かない
  const row = await env.DB.prepare(
    `INSERT INTO answers (place_id, notice_number, number, version_number, lines, word, created_at, created_by)
     SELECT place_id, number,
       (SELECT COALESCE(MAX(number), 0) + 1 FROM answers WHERE place_id = ? AND notice_number = ?),
       version_number, ?, ?, ?, ?
     FROM notices WHERE place_id = ? AND number = ?
     RETURNING number`,
  )
    .bind(placeId, noticeNumber, JSON.stringify(checked.answer.lines), checked.answer.word, now, createdBy, placeId, noticeNumber)
    .first<{ number: number }>()
  if (!row) return refuse(404, 'not_found')
  // 変更の履歴に「答えを置いた」を残す（決まり「変更の履歴」）
  await recordHistory(env, placeId, { kind: 'answer_placed', notice: noticeNumber, at: now, by: createdBy })
  const notice = await readNotice(placeId, noticeNumber, env)
  if (!notice) return refuse(404, 'not_found')
  return Response.json(notice, { status: 201 })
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

  // 明かりが変わった時だけ書く（今と同じ明かりを送られた時は、変えず、変更の履歴にも残さない）
  const changed = await env.DB.prepare('UPDATE notices SET lit = ? WHERE place_id = ? AND number = ? AND lit != ? RETURNING number')
    .bind(lit ? 1 : 0, placeId, noticeNumber, lit ? 1 : 0)
    .first<{ number: number }>()
  if (changed) {
    // 変更の履歴に「明かりを点けた」か「明かりを消した」を残す（決まり「変更の履歴」）
    await recordHistory(env, placeId, { kind: lit ? 'light_on' : 'light_off', notice: noticeNumber, at: new Date().toISOString(), by: name })
  }
  // 「!」の数も入れて返す。気づきが無い時は、断る
  const notice = await readNotice(placeId, noticeNumber, env)
  if (!notice) return refuse(404, 'not_found')
  return Response.json(notice)
}

/**
 * 「!」を足す（決まり「「!」を足す」）。POST /api/places/:placeId/notices/:number/bangs
 * X-Name は、足す人の名前（encodeURIComponent した物）。本文は要らない。
 * 同じ名前の人が、1つの気づきに足せるのは、1つ（2回目は、数を変えずに、今の気づきを返す）。
 * 気づきを置いた人も、その気づきに、1つ足せる。足した後の気づきが返る。
 */
export async function addBang(placeId: string, noticeNumber: number, request: Request, env: Env): Promise<Response> {
  const name = readHeader(request, 'X-Name')
  if (!name) return refuse(400, 'no_name')
  if ([...name].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  const exists = await readNotice(placeId, noticeNumber, env)
  if (!exists) return refuse(404, 'not_found')
  // 同じ名前の2回目は、表の決まり（PRIMARY KEY）で、入らない（入らなかった時は、行が返らない）
  const now = new Date().toISOString()
  const added = await env.DB.prepare('INSERT OR IGNORE INTO bangs (place_id, notice_number, name, created_at) VALUES (?, ?, ?, ?) RETURNING name')
    .bind(placeId, noticeNumber, name, now)
    .first<{ name: string }>()
  // 変更の履歴に「「!」を足した」を残す（足せた時だけ。決まり「変更の履歴」）
  if (added) await recordHistory(env, placeId, { kind: 'bang_added', notice: noticeNumber, at: now, by: name })
  const notice = await readNotice(placeId, noticeNumber, env)
  if (!notice) return refuse(404, 'not_found')
  return Response.json(notice)
}
