// scripts/github-import-check.mjs が使う、試しの Worker。受け口は本物（worker/index.ts）で、GitHub への問い合わせだけを偽物にする。
// 偽物の GitHub が返す大きさと印は、試す側が X-Check-Github（JSON の { size, sha }。フォルダの時は配列）で渡す。置き場所には出さない。
import { handle } from '../worker/index.ts'

const realFetch = globalThis.fetch
let github = null
globalThis.fetch = (input, init) =>
  String(input?.url ?? input).startsWith('https://api.github.com/') ? Promise.resolve(Response.json(Array.isArray(github) ? github : { type: 'file', ...github })) : realFetch(input, init)

export default {
  async fetch(request, env, ctx) {
    // GitHub でログインした印（試しの値）
    await env.DB.prepare('INSERT OR IGNORE INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind('check', 'test-token', '2100-01-01T00:00:00.000Z', new Date().toISOString())
      .run()
    github = JSON.parse(request.headers.get('X-Check-Github') ?? 'null')
    return handle(request, env, ctx)
  },
}
