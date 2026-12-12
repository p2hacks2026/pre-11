import { routeBuilds } from './builds.ts'
import { frameMove } from './frame-move.ts'
import { routeGithub } from './github.ts'
import { getHistory } from './history.ts'
import { addMemo, changeBang, placeAnswer, placeNotice, setWorking, withdrawNotice } from './notices.ts'
import { getParts } from './parts.ts'
import { addVersion, countPlaces, createPlace, getPlace, getVersionFile, openPlace } from './places.ts'
import { askSuggestions, consultNotice } from './suggestions.ts'

// 画面（src/）のファイルは、Cloudflare が先に返す。ここに来るのは、/api/ で始まる URL。
// D1 は env.DB、R2 は env.FILES で使う。

function notFound(): Response {
  return Response.json({ error: 'not_found' }, { status: 404 })
}

/** /api/ の受け口。思っていない失敗（D1 や R2 が使えない時など）も、決めた形（{ error }）で返す */
export async function handle(request: Request, env: Env, ctx?: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
  try {
    return await route(request, env, ctx)
  } catch (error) {
    console.error(error)
    return Response.json({ error: 'failed' }, { status: 500 })
  }
}

async function route(request: Request, env: Env, ctx?: Pick<ExecutionContext, 'waitUntil'>): Promise<Response> {
  let parts: string[]
  try {
    parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return notFound()
  }
  const [api, resource, placeId, sub, number, leaf, ...rest] = parts
  // /api/github/...（決まり「GitHub でログイン」）
  if (api === 'api' && resource === 'github') return routeGithub(parts.slice(2), request, env)
  // /api/builds...（決まり「Web のアプリの組み立て」）
  if (api === 'api' && resource === 'builds') return routeBuilds(parts.slice(2), request, env, ctx && ((work) => ctx.waitUntil(work)))
  // /api/frame-move/...（決まり「リンクで移る」。HTML のスクリプトが移った先。下の場所は、何でもよい）
  if (api === 'api' && resource === 'frame-move') return frameMove(request)
  if (api !== 'api' || resource !== 'places' || rest.length > 0) return notFound()

  // /api/places
  if (placeId === undefined) {
    return request.method === 'POST' ? createPlace(request, env) : notFound()
  }

  // /api/places/open（決まり「途中の場を開く」。場の番号は16文字なので、"open" とはぶつからない）
  if (placeId === 'open' && sub === undefined) {
    return request.method === 'POST' ? openPlace(request, env) : notFound()
  }

  // /api/places/counts（決まり「前に入った場」。"open" と同じく、場の番号とはぶつからない）
  if (placeId === 'counts' && sub === undefined) {
    return request.method === 'POST' ? countPlaces(request, env) : notFound()
  }

  // /api/places/:placeId/notices
  if (sub === 'notices' && number === undefined) {
    return request.method === 'POST' ? placeNotice(placeId, request, env) : notFound()
  }

  // /api/places/:placeId/notices/:number/bangs（「たしかに」を足す・取り消す）
  if (sub === 'notices' && leaf === 'bangs' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return request.method === 'POST' || request.method === 'DELETE' ? changeBang(placeId, Number(number), request, env) : notFound()
  }

  // /api/places/:placeId/notices/:number/answers（決まり「答え」）
  if (sub === 'notices' && leaf === 'answers' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return request.method === 'POST' ? placeAnswer(placeId, Number(number), request, env) : notFound()
  }

  // /api/places/:placeId/notices/:number/memo（決まり「ミニメモ」）
  if (sub === 'notices' && leaf === 'memo' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return request.method === 'POST' ? addMemo(placeId, Number(number), request, env) : notFound()
  }

  // /api/places/:placeId/notices/:number/work（決まり「取り組む」）
  if (sub === 'notices' && leaf === 'work' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return request.method === 'PUT' ? setWorking(placeId, Number(number), request, env) : notFound()
  }

  // /api/places/:placeId/notices/:number/consult（決まり「くらめちゃんに相談」）
  if (sub === 'notices' && leaf === 'consult' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return request.method === 'POST' ? consultNotice(placeId, Number(number), request, env) : notFound()
  }

  // /api/places/:placeId/notices/:number/withdraw（決まり「取り下げる」）
  if (sub === 'notices' && leaf === 'withdraw' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return request.method === 'POST' ? withdrawNotice(placeId, Number(number), request, env) : notFound()
  }

  // /api/places/:placeId/versions（解決にする。修正後の画面を、新しい版にする）
  if (sub === 'versions' && number === undefined) {
    return request.method === 'POST' ? addVersion(placeId, request, env, ctx && ((work) => ctx.waitUntil(work))) : notFound()
  }
  // /api/places/:placeId/suggestions（決まり「くらめちゃんの提案」）
  if (sub === 'suggestions' && number === undefined) {
    return request.method === 'POST' ? askSuggestions(placeId, request, env) : notFound()
  }
  if (request.method !== 'GET') return notFound()

  // /api/places/:placeId
  if (sub === undefined) return getPlace(placeId, env)

  // /api/places/:placeId/history（決まり「変更の履歴」）
  if (sub === 'history' && number === undefined) return getHistory(placeId, env)

  // /api/places/:placeId/parts（決まり「AI に渡す」）
  if (sub === 'parts' && number === undefined) return getParts(placeId, env)

  // /api/places/:placeId/versions/:number/file
  if (sub === 'versions' && leaf === 'file' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return getVersionFile(placeId, Number(number), env)
  }
  return notFound()
}

export default {
  fetch: handle,
} satisfies ExportedHandler<Env>
