import { anchorPart } from '../shared/follow.ts'
import { type PartsData, enclosingPart, partRatio } from '../shared/parts.ts'
import { openNoticesOn } from './notices.ts'
import { parseLayout } from './places.ts'
import { refuse } from './requests.ts'

/**
 * 解決していない気づきに結び付いた部品を読む（決まり「AI に渡す」）。GET /api/places/:placeId/parts
 * 部品は、決まり「気づきが付いてくる」と同じ物（付いてきた気づきは、付いてきた先の部品。分からない時は、線から決める）。
 * 画像の版と、地図の無い版と、背景だけに置いた気づきは null。部品を囲む押せる部品がある時は、enclosingPart も付く。
 * 読むだけで、履歴にも Discord にも出さない
 */
export async function getParts(placeId: string, env: Env): Promise<Response> {
  const latest = await env.DB.prepare('SELECT number, kind, layout FROM versions WHERE place_id = ? ORDER BY number DESC LIMIT 1')
    .bind(placeId)
    .first<{ number: number; kind: string; layout: string | null }>()
  if (!latest) return refuse(404, 'not_found')

  const layout = latest.kind === 'html' ? parseLayout(latest.layout) : null
  const open = await openNoticesOn(env, placeId, latest.number)
  // 読む間にほかの人が版を足した時は、気づきの所が新しい版の物になるので、地図から読み直す
  const after = await env.DB.prepare('SELECT MAX(number) AS number FROM versions WHERE place_id = ?').bind(placeId).first<{ number: number }>()
  if (after?.number !== latest.number) return getParts(placeId, env)
  const parts = open.map(({ number, lines, anchor }) => {
    const part = !layout ? null : anchor !== undefined ? anchor : anchorPart(layout, lines)
    if (!layout || !part) return { number, part: null }
    const around = enclosingPart(layout, part)
    return { number, part: partRatio(part, layout), ...(around ? { enclosingPart: partRatio(around, layout) } : {}) }
  })
  return Response.json({ versionNumber: latest.number, parts } satisfies PartsData)
}
