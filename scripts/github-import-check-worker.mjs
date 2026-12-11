// scripts/github-import-check.mjs が使う、試しの Worker。受け口は本物（worker/index.ts）で、GitHub への問い合わせだけを偽物にする。
// 偽物の GitHub が返す大きさと印は、試す側が X-Check-Github（JSON の { size, sha }。フォルダの時は配列）で渡す。置き場所には出さない。
import { handle } from '../worker/index.ts'
import { html } from './github-import-check-html.mjs'

// ログインしていない人の分（公開のリポジトリの確かめ）は、X-Check-Public（JSON の { mark, size }）の HTML が、公開の me/app にある事にする。
const realFetch = globalThis.fetch
let github = null
let published = null
const commit = 'c'.repeat(40)
const refs = `${commit} refs/heads/main\n`
globalThis.fetch = (input, init) => {
  const url = String(input?.url ?? input)
  if (url.startsWith('https://api.github.com/')) return Promise.resolve(Response.json(Array.isArray(github) ? github : { type: 'file', ...github }))
  if (url.startsWith('https://github.com/')) return Promise.resolve(new Response(`${(refs.length + 4).toString(16).padStart(4, '0')}${refs}0000`))
  if (url.startsWith('https://raw.githubusercontent.com/')) return Promise.resolve(new Response(html(published.mark, published.size)))
  return realFetch(input, init)
}

export default {
  async fetch(request, env, ctx) {
    // GitHub でログインした印（試しの値）
    await env.DB.prepare('INSERT OR IGNORE INTO github_logins (id, access_token, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .bind('check', 'test-token', '2100-01-01T00:00:00.000Z', new Date().toISOString())
      .run()
    github = JSON.parse(request.headers.get('X-Check-Github') ?? 'null')
    published = JSON.parse(request.headers.get('X-Check-Public') ?? 'null')
    return handle(request, env, ctx)
  },
}
