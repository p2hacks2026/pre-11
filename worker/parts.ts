import { anchorPart } from '../shared/follow.ts'
import type { Layout } from '../shared/layout.ts'
import type { Line } from '../shared/notices.ts'
import { type PartRatio, type PartsData, enclosingPart, partRatio } from '../shared/parts.ts'
import { openNoticesOn } from './notices.ts'
import { parseLayout } from './places.ts'
import { refuse } from './requests.ts'

type OpenParts = {
  version: { number: number; kind: 'image' | 'html'; fileKey: string }
  layout: Layout | null
  items: { number: number; lines: Line[]; part: PartRatio | null; enclosingPart?: PartRatio }[]
}

/**
 * いちばん新しい版と、その版の上の、解決していない気づきと、結び付いた部品。場が無い時は null。
 * 部品は、決まり「気づきが付いてくる」と同じ物（付いてきた気づきは、付いてきた先の部品。分からない時は、線から決める）。
 * 画像の版と、地図の無い版と、背景だけに置いた気づきは null。部品を囲む押せる部品がある時は、enclosingPart も付く
 */
export async function openPartsOn(env: Env, placeId: string): Promise<OpenParts | null> {
  const latest = await env.DB.prepare('SELECT number, kind, layout, file_key FROM versions WHERE place_id = ? ORDER BY number DESC LIMIT 1')
    .bind(placeId)
    .first<{ number: number; kind: 'image' | 'html'; layout: string | null; file_key: string }>()
  if (!latest) return null

  const layout = latest.kind === 'html' ? parseLayout(latest.layout) : null
  const open = await openNoticesOn(env, placeId, latest.number)
  // 読む間にほかの人が版を足した時は、気づきの所が新しい版の物になるので、地図から読み直す
  const after = await env.DB.prepare('SELECT MAX(number) AS number FROM versions WHERE place_id = ?').bind(placeId).first<{ number: number }>()
  if (after?.number !== latest.number) return openPartsOn(env, placeId)
  const items = open.map(({ number, lines, anchor }) => {
    const part = !layout ? null : anchor !== undefined ? anchor : anchorPart(layout, lines)
    if (!layout || !part) return { number, lines, part: null }
    const around = enclosingPart(layout, part)
    return { number, lines, part: partRatio(part, layout), ...(around ? { enclosingPart: partRatio(around, layout) } : {}) }
  })
  return { version: { number: latest.number, kind: latest.kind, fileKey: latest.file_key }, layout, items }
}

/**
 * 解決していない気づきに結び付いた部品を読む（決まり「AI に渡す」）。GET /api/places/:placeId/parts
 * 読むだけで、履歴にも Discord にも出さない
 */
export async function getParts(placeId: string, env: Env): Promise<Response> {
  const open = await openPartsOn(env, placeId)
  if (!open) return refuse(404, 'not_found')
  const parts = open.items.map(({ number, part, enclosingPart: around }) => ({ number, part, ...(around ? { enclosingPart: around } : {}) }))
  return Response.json({ versionNumber: open.version.number, parts } satisfies PartsData)
}
