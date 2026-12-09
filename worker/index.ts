import { createPlace, getPlace, getVersionFile } from './places.ts'

// 画面（src/）のファイルは、Cloudflare が先に返す。ここに来るのは、/api/ で始まる URL。
// D1 は env.DB、R2 は env.FILES で使う。

function notFound(): Response {
  return Response.json({ error: 'not_found' }, { status: 404 })
}

export async function handle(request: Request, env: Env): Promise<Response> {
  let parts: string[]
  try {
    parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent)
  } catch {
    return notFound()
  }
  const [api, resource, placeId, sub, number, leaf, ...rest] = parts
  if (api !== 'api' || resource !== 'places' || rest.length > 0) return notFound()

  // /api/places
  if (placeId === undefined) {
    return request.method === 'POST' ? createPlace(request, env) : notFound()
  }
  if (request.method !== 'GET') return notFound()

  // /api/places/:placeId
  if (sub === undefined) return getPlace(placeId, env)

  // /api/places/:placeId/versions/:number/file
  if (sub === 'versions' && leaf === 'file' && /^[1-9][0-9]{0,8}$/.test(number ?? '')) {
    return getVersionFile(placeId, Number(number), env)
  }
  return notFound()
}

export default {
  fetch: handle,
} satisfies ExportedHandler<Env>
