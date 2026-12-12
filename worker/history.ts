import type { HistoryKind, HistoryRow } from '../shared/history.ts'
import { refuse } from './requests.ts'

// 変更の履歴を、D1（表）に残す・読む（決まり「変更の履歴」）。

/** 残す1行。気づきに関わる時は notice、版に関わる時は version を入れる */
type Entry = { kind: HistoryKind; notice?: number; version?: number; at: string; by: string }

const INSERT_HISTORY = 'INSERT INTO history (place_id, kind, notice_number, version_number, created_at, created_by)'

const historyValues = (placeId: string, entry: Entry) => [placeId, entry.kind, entry.notice ?? null, entry.version ?? null, entry.at, entry.by] as const

/** 1行を残す文（D1 の batch にも入れられるように、文のまま返す） */
export function historyStatement(env: Env, placeId: string, entry: Entry): D1PreparedStatement {
  return env.DB.prepare(`${INSERT_HISTORY} VALUES (?, ?, ?, ?, ?, ?)`).bind(...historyValues(placeId, entry))
}

/** 版 number が、このファイル（fileKey）で入った時だけ、1行を残す文（版を足すのと同じ batch に入れる） */
export function historyStatementIfVersion(env: Env, placeId: string, entry: Entry, number: number, fileKey: string): D1PreparedStatement {
  return env.DB.prepare(`${INSERT_HISTORY} SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM versions WHERE place_id = ? AND number = ? AND file_key = ?)`).bind(
    ...historyValues(placeId, entry),
    placeId,
    number,
    fileKey,
  )
}

/**
 * 気づきが condition（決まった SQL の条件。使う人が入れた物は入れない）の時だけ、1行を残す文。
 * 気づきを変える文と同じ batch の、先に入れる（変わる時だけ、1行が残る）
 */
export function historyStatementIfNotice(env: Env, placeId: string, entry: Entry & { notice: number }, condition: string, ...params: string[]): D1PreparedStatement {
  return env.DB.prepare(`${INSERT_HISTORY} SELECT ?, ?, ?, ?, ?, ? FROM notices WHERE place_id = ? AND number = ? AND ${condition}`).bind(
    ...historyValues(placeId, entry),
    placeId,
    entry.notice,
    ...params,
  )
}

/** 1行を残す */
export async function recordHistory(env: Env, placeId: string, entry: Entry): Promise<void> {
  await historyStatement(env, placeId, entry).run()
}

// 6版より前の「明かりを点けた・消した」の行は、「直す!」を付けた・外した行として読む（決まり「「直す!」」。意味が同じなので）
const legacyKinds: Record<string, HistoryKind> = { light_on: 'fix_added', light_off: 'fix_removed' }

type Row = { id: number; kind: HistoryKind; notice_number: number | null; version_number: number | null; created_at: string; created_by: string }

/** 変更の履歴を読む。GET /api/places/:placeId/history。新しい順の行（{ rows }）が返る */
export async function getHistory(placeId: string, env: Env): Promise<Response> {
  const place = await env.DB.prepare('SELECT id FROM places WHERE id = ?').bind(placeId).first()
  if (!place) return refuse(404, 'not_found')
  const rows = await env.DB.prepare(
    'SELECT id, kind, notice_number, version_number, created_at, created_by FROM history WHERE place_id = ? ORDER BY id DESC',
  )
    .bind(placeId)
    .all<Row>()
  const data: HistoryRow[] = rows.results.map((row) => ({
    id: row.id,
    kind: legacyKinds[row.kind] ?? row.kind,
    noticeNumber: row.notice_number,
    versionNumber: row.version_number,
    createdAt: row.created_at,
    createdBy: row.created_by,
  }))
  return Response.json({ rows: data })
}
