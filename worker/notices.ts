import { type Move, type VersionShape, composeMoves, followNotice, moveLines, stay } from '../shared/follow.ts'
import { type Part, checkLayout } from '../shared/layout.ts'
import { type Line, MAX_NOTICE_BYTES, MEMO_MAX_BYTES, MEMO_MAX_LINES, checkAnswer, checkMemo, checkNotice } from '../shared/notices.ts'
import { notifyDiscord } from './discord.ts'
import { historyStatementIfNotice, recordHistory } from './history.ts'
import { MAX_NAME_LENGTH, readHeader, refuse } from './requests.ts'

// 気づきを、D1（表）に置く・読む（決まり「気づきの置き方」）。

/** 画面へ返す、気づき1つの形 */
export type NoticeData = {
  number: number
  versionNumber: number
  lines: Line[]
  word: string
  /** ミニスペースの絵（決まり「ミニスペース」）。点は、ミニスペースの左上からの割合。無い時は [] */
  sketch: Line[]
  createdAt: string
  createdBy: string
  /** 明かりが点いているか（決まり「明かり」）。「!」の数が 2 以上の時に点く。置いたばかりの気づきは false */
  lit: boolean
  /** 「直す!」が付いているか（決まり「「直す!」」）。表の列 lit に入っている（6版より前の「明かりが点いた」も、そのまま「直す!」として読む） */
  fixed: boolean
  /** 「!」の数（決まり「「!」を足す」）。置いた時に付く「!」を 1 と数え、足された数を足す */
  bangs: number
  /** 「たしかに」を押した人の名前（置いた時の 1 の分は入らない）。画面が、押した人のボタンの色を決めるのに使う */
  bangNames: string[]
  /** 解決した時にできた版の番号（決まり「解決」）。解決していない時と、7版より前の「直す!」の気づきは null */
  solvedVersion: number | null
  /** 解決した人が入れた名前（決まり「名前の出方」）。解決していない時は null */
  solvedBy: string | null
  /** その気づきに付いた答え（決まり「答え」）。置いた順 */
  answers: AnswerData[]
  /** 「◯◯さん取り組み中」の札の名前（決まり「取り組む」）。札が無い時は null */
  workingBy: string | null
  /**
   * その気づきが出ている版と、その版の上での線の動かし方（決まり「気づきが付いてくる」）。版の古い順。
   * 1つ目は、置いた版（動かさない）。2つ目からは、付いてきた版。その版の上の線は、lines を move で動かした所
   */
  appearances: Appearance[]
}

/** 気づきが出ている版1つ。move は、置いた版の上の割合 → この版の上の割合 */
export type Appearance = { versionNumber: number; move: Move }

type AppearanceRow = { notice_number: number; version_number: number; sx: number; sy: number; tx: number; ty: number }

const toAppearance = (row: AppearanceRow): Appearance => ({ versionNumber: row.version_number, move: { sx: row.sx, sy: row.sy, tx: row.tx, ty: row.ty } })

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
  /** ミニスペースの絵（JSON） */
  sketch: string
  created_at: string
  created_by: string
  /** 「直す!」が付いているか（1 か 0）。列の名前は、6版より前の「明かり」のまま */
  lit: number
  solved_version: number | null
  solved_by: string | null
  /** 「!」（「たしかに」）を足した人の名前の並び（JSON）。置いた時の「!」は入らない。置いたばかりの時は、無い */
  bang_names?: string
  /** 「取り組み中」の札の名前。札が無い時は NULL */
  working_by: string | null
}

/** 気づきを読む時の列 */
const BASE_COLUMNS = 'number, version_number, lines, word, sketch, created_at, created_by, lit, solved_version, working_by'
const NOTICE_COLUMNS = `${BASE_COLUMNS}, solved_by`

/** 気づきを、足された「!」の数と一緒に読む時の列（SELECT で使う） */
const NOTICE_COLUMNS_WITH_BANGS = `${BASE_COLUMNS},
  -- 7版より前に「直す!」を付けた気づきの「解決した人」は、変更の履歴の、いちばん新しい「直す!」を付けた行の人
  COALESCE(solved_by, (SELECT created_by FROM history WHERE history.place_id = notices.place_id AND history.notice_number = notices.number
    AND history.kind IN ('fix_added', 'light_on') ORDER BY history.id DESC LIMIT 1)) AS solved_by,
  (SELECT json_group_array(name) FROM bangs WHERE bangs.place_id = notices.place_id AND bangs.notice_number = notices.number) AS bang_names`

/** 明かりが点く「!」の数（決まり「明かり」） */
export const LIT_BANGS = 2

const toData = (row: NoticeRow, answers: AnswerData[] = [], followed: Appearance[] = []): NoticeData => {
  const bangNames = row.bang_names ? (JSON.parse(row.bang_names) as string[]) : []
  const bangs = 1 + bangNames.length
  return {
    number: row.number,
    versionNumber: row.version_number,
    lines: JSON.parse(row.lines) as Line[],
    word: row.word,
    sketch: JSON.parse(row.sketch) as Line[],
    createdAt: row.created_at,
    createdBy: row.created_by,
    lit: bangs >= LIT_BANGS,
    fixed: row.lit === 1,
    bangs,
    bangNames,
    // 解決を外した（6版の「直す!」を外した）気づきには、解決の版と人を付けない
    solvedVersion: row.lit === 1 ? row.solved_version : null,
    solvedBy: row.lit === 1 ? row.solved_by : null,
    answers,
    workingBy: row.working_by ?? null,
    appearances: [{ versionNumber: row.version_number, move: stay }, ...followed],
  }
}

/** 気づきを1つ、足された「!」の数と、答えと一緒に読む。無い時は null */
async function readNotice(placeId: string, noticeNumber: number, env: Env): Promise<NoticeData | null> {
  const row = await env.DB.prepare(`SELECT ${NOTICE_COLUMNS_WITH_BANGS} FROM notices WHERE place_id = ? AND number = ? AND withdrawn_by IS NULL`)
    .bind(placeId, noticeNumber)
    .first<NoticeRow>()
  if (!row) return null
  const answers = await env.DB.prepare(`SELECT ${ANSWER_COLUMNS} FROM answers WHERE place_id = ? AND notice_number = ? ORDER BY number`)
    .bind(placeId, noticeNumber)
    .all<AnswerRow>()
  const followed = await env.DB.prepare(`SELECT ${APPEARANCE_COLUMNS} FROM notice_versions WHERE place_id = ? AND notice_number = ? ORDER BY version_number`)
    .bind(placeId, noticeNumber)
    .all<AppearanceRow>()
  return toData(row, answers.results.map(toAnswer), followed.results.map(toAppearance))
}

/** 付いてきた版を読む時の列 */
const APPEARANCE_COLUMNS = 'notice_number, version_number, sx, sy, tx, ty'

/**
 * 気づきを置く。POST /api/places/:placeId/notices
 * 本文は JSON（{ lines, word, sketch, versionNumber }）。sketch は、ミニスペースの絵（無くてもよい）。versionNumber は、描いた版（無くてもよい）。
 * X-Name は、置く人の名前（encodeURIComponent した物）。置くのは、その場の、いちばん新しい版。番号は、その場で置いた順に 1 から。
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
    `INSERT INTO notices (place_id, number, version_number, lines, word, sketch, created_at, created_by)
     SELECT ?, (SELECT COALESCE(MAX(number), 0) + 1 FROM notices WHERE place_id = ?), ?, ?, ?, ?, ?, ?
     WHERE (SELECT MAX(number) FROM versions WHERE place_id = ?) = ?
     RETURNING ${NOTICE_COLUMNS}`,
  )
    .bind(
      placeId,
      placeId,
      drawnOn,
      JSON.stringify(checked.notice.lines),
      checked.notice.word,
      JSON.stringify(checked.notice.sketch),
      new Date().toISOString(),
      createdBy,
      placeId,
      drawnOn,
    )
    .first<NoticeRow>()
  // 描いた後に、新しい版が足された
  if (!row) return refuse(409, 'stale_version')
  // 変更の履歴に「気づきを置いた」を残す（決まり「変更の履歴」）
  await recordHistory(env, placeId, { kind: 'notice_placed', notice: row.number, at: row.created_at, by: row.created_by })
  await notifyDiscord(env, request, placeId, { kind: 'notice_placed', by: createdBy, notice: row.number })
  return Response.json(toData(row), { status: 201 })
}

/** 場の、全部の気づきを、番号の順に読む */
export async function listNotices(placeId: string, env: Env): Promise<NoticeData[]> {
  const rows = await env.DB.prepare(`SELECT ${NOTICE_COLUMNS_WITH_BANGS} FROM notices WHERE place_id = ? AND withdrawn_by IS NULL ORDER BY number`)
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
  // 付いてきた版も、場の全部を1回で読んで、気づきごとに分ける
  const followed = await env.DB.prepare(`SELECT ${APPEARANCE_COLUMNS} FROM notice_versions WHERE place_id = ? ORDER BY notice_number, version_number`)
    .bind(placeId)
    .all<AppearanceRow>()
  const followedBy = new Map<number, Appearance[]>()
  for (const row of followed.results) {
    const list = followedBy.get(row.notice_number) ?? []
    list.push(toAppearance(row))
    followedBy.set(row.notice_number, list)
  }
  return rows.results.map((row) => toData(row, byNotice.get(row.number), followedBy.get(row.number)))
}

/**
 * 場の気づきの今の様子（数・番号・「直す!」（列 lit）・取り下げたか）を1つの文字にする式。版を足す時に、付いてくる気づきを決めてから表に入れるまでに、
 * ほかの人が気づきを置いたり、「直す!」を変えたりしていないかを確かめるために使う（変わっていたら、決め直す）
 */
export const NOTICE_STATE_SQL = `SELECT COUNT(*) || ':' || COALESCE(group_concat(number || '=' || lit || withdrawn), '') FROM (SELECT number, lit, CASE WHEN withdrawn_by IS NULL THEN '' ELSE 'w' END AS withdrawn FROM notices WHERE place_id = ? ORDER BY number)`

/** 解決していない気づき1つの、いちばん新しい版の上での姿。shown は、置いた版 → その版 の動かし方。lines は、その版の上の線 */
export type OpenNotice = { number: number; shown: Move; lines: Line[]; anchor: Part | null | undefined }

/**
 * 解決していない気づきの全部（solving の、今解決にする物は除く）の、版 version（いちばん新しい版）の上での姿（番号の順）。
 * anchor は、結び付いた部品（null は背景だけ。undefined は分からないので、線から決める）
 */
export async function openNoticesOn(env: Env, placeId: string, version: number, solving: number[] = []): Promise<OpenNotice[]> {
  // 解決していない気づきと、その気づきが、最後に出た所（付いてきた版の行。置いた版にしか出ていない時は、行が無い）。
  // 6版で「付いてこなかった」気づきは、最後に出た版が version より前。レビューの場では、同じ割合の所に出ているので、version の上もその所とする
  const rows = await env.DB.prepare(
    `SELECT n.number, n.lines, n.version_number, v.version_number AS shown_on, v.sx, v.sy, v.tx, v.ty, v.anchor FROM notices n
       LEFT JOIN notice_versions v ON v.place_id = n.place_id AND v.notice_number = n.number
         AND v.version_number = (SELECT MAX(version_number) FROM notice_versions WHERE place_id = n.place_id AND notice_number = n.number)
     WHERE n.place_id = ? AND n.lit = 0 AND n.withdrawn_by IS NULL AND n.number NOT IN (SELECT value FROM json_each(?))
     ORDER BY n.number`,
  )
    .bind(placeId, JSON.stringify(solving))
    .all<{ number: number; lines: string; version_number: number; shown_on: number | null; sx: number; sy: number; tx: number; ty: number; anchor: string | null }>()
  return rows.results.map((row) => {
    const shown: Move = row.shown_on === null ? stay : { sx: row.sx, sy: row.sy, tx: row.tx, ty: row.ty }
    const lines = moveLines(JSON.parse(row.lines) as Line[], shown)
    // 結び付いた部品は、version に出ている時だけ使う（出ていなかった物は、version の上の所から決める）
    const anchor = (row.shown_on ?? row.version_number) === version ? readAnchor(row.anchor) : undefined
    return { number: row.number, shown, lines, anchor }
  })
}

/**
 * 新しい版ができた時に、付いてくる気づきを、表に入れる文（決まり「気づきが付いてくる」）。
 * prev は、それまでのいちばん新しい版、next は新しい版。解決していない気づきの全部（solving の、今解決にする物は除く）の
 * 1つずつで、shared/follow.ts の followNotice を使う。
 * 付いてきた気づきの、新しい版の上での動かし方は、「置いた版 → prev」と「prev → next」をつなげた物
 */
export async function followStatements(
  env: Env,
  placeId: string,
  prev: VersionShape & { number: number },
  next: VersionShape & { number: number },
  solving: number[] = [],
): Promise<D1PreparedStatement[]> {
  const statements: D1PreparedStatement[] = []
  for (const { number, shown, lines, anchor } of await openNoticesOn(env, placeId, prev.number, solving)) {
    const result = followNotice(prev, next, { lines, fixed: false, anchor })
    if (!result.followed) continue
    const move = composeMoves(shown, result.move)
    statements.push(
      env.DB.prepare('INSERT INTO notice_versions (place_id, notice_number, version_number, sx, sy, tx, ty, anchor) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(
        placeId,
        number,
        next.number,
        move.sx,
        move.sy,
        move.tx,
        move.ty,
        result.anchor === undefined ? null : JSON.stringify(result.anchor),
      ),
    )
  }
  return statements
}

/**
 * 気づきを解決にする文（決まり「解決」）。版 version が、このファイル（fileKey）で入った時だけ変える（版を足すのと同じ batch に入れる）。
 * 番号の並びは、JSON の1つの値で渡す（D1 の文に付けられる値の数に、上限があるため）
 */
export function solveStatement(env: Env, placeId: string, numbers: number[], version: number, by: string, fileKey: string): D1PreparedStatement {
  return env.DB.prepare(
    `UPDATE notices SET lit = 1, solved_version = ?, solved_by = ?
     WHERE place_id = ? AND withdrawn_by IS NULL AND number IN (SELECT value FROM json_each(?))
       AND EXISTS (SELECT 1 FROM versions WHERE place_id = ? AND number = ? AND file_key = ?)`,
  ).bind(version, by, placeId, JSON.stringify(numbers), placeId, version, fileKey)
}

/** numbers の気づきが、全部、この場にあって、解決していないか。無い番号がある時は 'unknown'、解決した物がある時は 'solved' */
export async function checkSolvable(env: Env, placeId: string, numbers: number[]): Promise<'ok' | 'unknown' | 'solved'> {
  const rows = await env.DB.prepare('SELECT lit FROM notices WHERE place_id = ? AND withdrawn_by IS NULL AND number IN (SELECT value FROM json_each(?))')
    .bind(placeId, JSON.stringify(numbers))
    .all<{ lit: number }>()
  if (rows.results.length !== numbers.length) {
    // 選んでいる間に、ほかの人が取り下げた気づきがある時は、見ていた画面が古いので、解決した時と同じに、読み直しを促す
    const withdrawn = await env.DB.prepare('SELECT COUNT(*) AS count FROM notices WHERE place_id = ? AND withdrawn_by IS NOT NULL AND number IN (SELECT value FROM json_each(?))')
      .bind(placeId, JSON.stringify(numbers))
      .first<{ count: number }>()
    return (withdrawn?.count ?? 0) > 0 ? 'solved' : 'unknown'
  }
  return rows.results.some((row) => row.lit === 1) ? 'solved' : 'ok'
}

/** 表に入れた、結び付いた部品を読む。'null' は背景だけ（null）。無い時と、読めない時は、分からない（undefined） */
function readAnchor(text: string | null): Part | null | undefined {
  if (text === null) return undefined
  try {
    const value: unknown = JSON.parse(text)
    if (value === null) return null
    return checkLayout({ width: 1, height: 1, parts: [value] })?.parts[0]
  } catch {
    return undefined
  }
}

/**
 * 返信を置く（決まり「返信」）。POST /api/places/:placeId/notices/:number/answers
 * 本文は JSON（{ word }）。返信は一言だけで、空の時は置かれない。X-Name は、置く人の名前（encodeURIComponent した物）。
 * 解決した気づきには、置けない（409 と solved。決まり「解決した気づきを見る」）。
 * 番号は、その気づきで置いた順に 1 から。返信を足した後の気づきが返る。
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
  const found = await env.DB.prepare('SELECT number FROM notices WHERE place_id = ? AND number = ? AND withdrawn_by IS NULL').bind(placeId, noticeNumber).first()
  if (!found) return refuse(404, 'not_found')

  // 番号は、表に書く時に決める（同時に置かれても、同じ番号にならないように、1つの文で書く）。
  // 解決していないかも、同じ文で確かめる。版の番号は、その気づきが出ている、いちばん新しい版
  const row = await env.DB.prepare(
    `INSERT INTO answers (place_id, notice_number, number, version_number, lines, word, created_at, created_by)
     SELECT place_id, number,
       (SELECT COALESCE(MAX(number), 0) + 1 FROM answers WHERE place_id = ? AND notice_number = ?),
       COALESCE((SELECT MAX(version_number) FROM notice_versions WHERE place_id = ? AND notice_number = ?), notices.version_number),
       '[]', ?, ?, ?
     FROM notices WHERE place_id = ? AND number = ? AND lit = 0 AND withdrawn_by IS NULL
     RETURNING number`,
  )
    .bind(placeId, noticeNumber, placeId, noticeNumber, checked.answer.word, now, createdBy, placeId, noticeNumber)
    .first<{ number: number }>()
  if (!row) {
    // 押している間に、取り下げられた時は、解決ではなく、無い気づき
    const now = await readNotice(placeId, noticeNumber, env)
    return now ? refuse(409, 'solved') : refuse(404, 'not_found')
  }
  // 変更の履歴に「返信を置いた」を残す（決まり「変更の履歴」）
  await recordHistory(env, placeId, { kind: 'answer_placed', notice: noticeNumber, at: now, by: createdBy })
  await notifyDiscord(env, request, placeId, { kind: 'answer_placed', by: createdBy, notice: noticeNumber })
  const notice = await readNotice(placeId, noticeNumber, env)
  if (!notice) return refuse(404, 'not_found')
  return Response.json(notice, { status: 201 })
}

/** 「たしかに」を足す（POST）・取り消す（DELETE）。どちらも X-Name の人の分だけ。再送時は変えずに again を返す。 */
export async function changeBang(placeId: string, noticeNumber: number, request: Request, env: Env): Promise<Response> {
  const name = readHeader(request, 'X-Name')
  if (!name) return refuse(400, 'no_name')
  if ([...name].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  const remove = request.method === 'DELETE'
  const now = new Date().toISOString()
  const open = 'lit = 0 AND withdrawn_by IS NULL'
  const hasBang = 'EXISTS (SELECT 1 FROM bangs WHERE place_id = notices.place_id AND notice_number = notices.number AND name = ?)'
  // 変更と履歴を一緒に確定する。同じ名前で再送しても、履歴を増やさない。
  const results = await env.DB.batch([
    historyStatementIfNotice(
      env,
      placeId,
      { kind: remove ? 'bang_removed' : 'bang_added', notice: noticeNumber, at: now, by: name },
      `${open} AND ${remove ? '' : 'NOT '}${hasBang}`,
      name,
    ),
    remove
      ? env.DB.prepare(
          `DELETE FROM bangs WHERE place_id = ? AND notice_number = ? AND name = ?
           AND EXISTS (SELECT 1 FROM notices WHERE place_id = bangs.place_id AND number = bangs.notice_number AND ${open})`,
        ).bind(placeId, noticeNumber, name)
      : env.DB.prepare(
          `INSERT OR IGNORE INTO bangs (place_id, notice_number, name, created_at)
           SELECT place_id, number, ?, ? FROM notices WHERE place_id = ? AND number = ? AND ${open}`,
        ).bind(name, now, placeId, noticeNumber),
  ])
  const changed = results[1].meta.changes > 0
  const notice = await readNotice(placeId, noticeNumber, env)
  if (!notice) return refuse(404, 'not_found')
  if (!changed && notice.fixed) return refuse(409, 'solved')
  return Response.json({ ...notice, again: !changed })
}

/**
 * ミニメモに描き足す（決まり「ミニメモ」）。POST /api/places/:placeId/notices/:number/memo
 * 本文は JSON（{ lines }）。X-Name は、描く人の名前（encodeURIComponent した物）。その場を開ける人なら、誰でも描き足せる。
 * 線は、そのミニメモに足すだけ（消せない。消しゴムは、紙の色の太い線を足す物）。ミニメモの絵は、気づきの sketch に入っている
 * （6版の「ミニスペース」の絵も、そのまま、ミニメモの絵として読む）。
 * 足すと 200 本を超える時（と、絵が大きすぎる時）は、どの線も足さず、409 と memo_full。解決した気づきには足せず、409 と solved。
 * 足した後の気づきが返る。
 * 変更の履歴に「ミニメモに描いた」を残す。Discord には知らせない
 */
export async function addMemo(placeId: string, noticeNumber: number, request: Request, env: Env): Promise<Response> {
  const name = readHeader(request, 'X-Name')
  if (!name) return refuse(400, 'no_name')
  if ([...name].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  const size = Number(request.headers.get('Content-Length') ?? '')
  if (!Number.isInteger(size) || size <= 0) return refuse(400, 'bad_memo')
  if (size > MAX_NOTICE_BYTES) return refuse(413, 'too_large')
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_NOTICE_BYTES) return refuse(413, 'too_large')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return refuse(400, 'bad_memo')
  }
  const checked = checkMemo(value)
  if (!checked.ok) return refuse(400, checked.error)

  const exists = await readNotice(placeId, noticeNumber, env)
  if (!exists) return refuse(404, 'not_found')
  // 足す線と、今の絵を、1つの文の中でつなぐ（同時に描き足されても、どちらの線も残り、上限も超えない）。
  // 絵は、いつも JSON.stringify で書いた配列なので、終わりの ] を外して、足す線をつなげる
  const added = JSON.stringify(checked.lines)
  const now = new Date().toISOString()
  const updated = await env.DB.prepare(
    `UPDATE notices SET sketch = CASE WHEN json_array_length(sketch) = 0 THEN ?1 ELSE substr(sketch, 1, length(sketch) - 1) || ',' || substr(?1, 2) END
     WHERE place_id = ?2 AND number = ?3 AND lit = 0 AND withdrawn_by IS NULL AND json_array_length(sketch) + ?4 <= ?5 AND length(lines) + length(word) + length(sketch) + length(?1) <= ?6
     RETURNING number`,
  )
    .bind(added, placeId, noticeNumber, checked.lines.length, MEMO_MAX_LINES, MEMO_MAX_BYTES)
    .first<{ number: number }>()
  // 解決した気づきには、足せない（古い画面から押した時。「たしかに」と返信と同じ）
  if (!updated) {
    const now = await readNotice(placeId, noticeNumber, env)
    // 足している間に、取り下げられた時は、無い気づき
    if (!now) return refuse(404, 'not_found')
    return refuse(409, now.fixed ? 'solved' : 'memo_full')
  }
  // 変更の履歴に「ミニメモに描いた」を残す（決まり「変更の履歴」。知らせは出さない）
  await recordHistory(env, placeId, { kind: 'memo_drawn', notice: noticeNumber, at: now, by: name })
  const notice = await readNotice(placeId, noticeNumber, env)
  if (!notice) return refuse(404, 'not_found')
  return Response.json(notice)
}

/** 札を変える時に送る物の大きさの上限（{ "working": true } だけなので、小さくてよい） */
const MAX_WORK_BYTES = 1_000

/**
 * 「取り組む」の札を付ける・外す（決まり「取り組む」）。PUT /api/places/:placeId/notices/:number/work
 * 本文は JSON（{ working: true か false }）。X-Name は、押した人の名前（encodeURIComponent した物）。
 * true で「◯◯さん取り組み中」（◯◯ は押した人の名前）の札が付く。もう札が付いている時は、変えない（先に押した人の札のまま）。
 * false で札を外す。その場を開ける人なら、誰でも外せる（札の人でなくてよい）。
 * 解決した気づきでは変えられず、409 と solved。
 * 変わった時だけ、変更の履歴に「取り組み始めた」「取り組みをやめた」を残す。Discord には知らせない。変えた後の気づきが返る
 */
export async function setWorking(placeId: string, noticeNumber: number, request: Request, env: Env): Promise<Response> {
  const name = readHeader(request, 'X-Name')
  if (!name) return refuse(400, 'no_name')
  if ([...name].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  // 大きさが分からない送り方と、大きすぎる物は、読む前に断る
  const size = Number(request.headers.get('Content-Length') ?? '')
  if (!Number.isInteger(size) || size <= 0) return refuse(400, 'bad_work')
  if (size > MAX_WORK_BYTES) return refuse(413, 'too_large')
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_WORK_BYTES) return refuse(413, 'too_large')
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return refuse(400, 'bad_work')
  }
  const working = typeof value === 'object' && value !== null ? (value as { working?: unknown }).working : undefined
  if (typeof working !== 'boolean') return refuse(400, 'bad_work')

  // 札が無い時だけ付け、札がある時だけ外す（同時に押されても、先に押した人の札になる）。
  // 変更の履歴の「取り組み始めた」「取り組みをやめた」は、札と一緒に入れる（片方だけが残らないように。知らせは出さない）
  const condition = working ? 'lit = 0 AND withdrawn_by IS NULL AND working_by IS NULL' : 'lit = 0 AND withdrawn_by IS NULL AND working_by IS NOT NULL'
  const results = await env.DB.batch([
    historyStatementIfNotice(env, placeId, { kind: working ? 'work_started' : 'work_stopped', notice: noticeNumber, at: new Date().toISOString(), by: name }, condition),
    working
      ? env.DB.prepare(`UPDATE notices SET working_by = ? WHERE place_id = ? AND number = ? AND ${condition}`).bind(name, placeId, noticeNumber)
      : env.DB.prepare(`UPDATE notices SET working_by = NULL WHERE place_id = ? AND number = ? AND ${condition}`).bind(placeId, noticeNumber),
  ])
  const changed = results[1].meta.changes > 0
  const notice = await readNotice(placeId, noticeNumber, env)
  if (!notice) return refuse(404, 'not_found')
  // 解決した気づきの札は、変えられない（古い画面から押した時。「たしかに」と返信と同じ）
  if (!changed && notice.fixed) return refuse(409, 'solved')
  return Response.json(notice)
}

/**
 * 気づきを取り下げる（決まり「取り下げる」）。POST /api/places/:placeId/notices/:number/withdraw
 * 本文は要らない。X-Name は、取り下げる人の名前（encodeURIComponent した物）。その場を開ける人なら、誰でも取り下げられる（置いた人だけ、にはしない）。
 * 取り下げた気づきは、場を読む受け口・数・新しい版・「AI に渡す」の部品・くらめちゃんの提案から外れる（表の行は残し、列 withdrawn_by に名前を入れる。
 * 番号は、次に置く気づきに使い回さない）。取り下げを元に戻す受け口は無い。
 * 解決した気づきは、取り下げられず、409 と solved。無い気づき（と、取り下げた気づき）は、404 と not_found。
 * 変更の履歴に「取り下げた」を、取り下げと一緒に残す。Discord には知らせない。取り下げた気づきの番号 { number } が返る
 */
export async function withdrawNotice(placeId: string, noticeNumber: number, request: Request, env: Env): Promise<Response> {
  const name = readHeader(request, 'X-Name')
  if (!name) return refuse(400, 'no_name')
  if ([...name].length > MAX_NAME_LENGTH) return refuse(400, 'name_too_long')

  // 解決していない、取り下げていない気づきだけを取り下げる（同時に押されても、1回だけ。履歴は、取り下げと一緒に入れる）
  const condition = 'lit = 0 AND withdrawn_by IS NULL'
  const results = await env.DB.batch([
    historyStatementIfNotice(env, placeId, { kind: 'notice_withdrawn', notice: noticeNumber, at: new Date().toISOString(), by: name }, condition),
    env.DB.prepare(`UPDATE notices SET withdrawn_by = ? WHERE place_id = ? AND number = ? AND ${condition}`).bind(name, placeId, noticeNumber),
  ])
  if (results[1].meta.changes > 0) return Response.json({ number: noticeNumber })
  // 取り下げられなかった理由。解決した気づきは solved、無い気づきと、もう取り下げた気づきは not_found
  const row = await env.DB.prepare('SELECT lit FROM notices WHERE place_id = ? AND number = ? AND withdrawn_by IS NULL').bind(placeId, noticeNumber).first<{ lit: number }>()
  return row?.lit === 1 ? refuse(409, 'solved') : refuse(404, 'not_found')
}
