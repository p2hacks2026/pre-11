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
// 組み立て（決まり「Web のアプリの組み立て」）の分は、X-Check-Build（JSON の { mark, size, conclusion }）の様子の Actions があることにする
let build = null
let requested = ''

/** GitHub Actions の成果物と同じ形の zip（ファイル1つ） */
async function zip(name, content) {
  const fileName = new TextEncoder().encode(name)
  const packed = new Uint8Array(await new Response(new Response(content).body.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  const header = (length, fields) => {
    const view = new DataView(new ArrayBuffer(length))
    for (const [at, size, value] of fields) size === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true)
    return new Uint8Array(view.buffer)
  }
  const local = header(30, [[0, 4, 0x04034b50], [8, 2, 8], [18, 4, packed.length], [22, 4, content.length], [26, 2, fileName.length]])
  const entry = header(46, [[0, 4, 0x02014b50], [10, 2, 8], [20, 4, packed.length], [24, 4, content.length], [28, 2, fileName.length]])
  const end = header(22, [[0, 4, 0x06054b50], [8, 2, 1], [10, 2, 1], [12, 4, 46 + fileName.length], [16, 4, 30 + fileName.length + packed.length]])
  return new Uint8Array(await new Blob([local, fileName, packed, entry, fileName, end]).arrayBuffer())
}

async function actions(url, init) {
  if (url.endsWith('/dispatches')) {
    requested = JSON.parse(init.body).inputs.build_id
    return new Response(null, { status: 204 })
  }
  if (url.includes('/runs?')) return Response.json({ workflow_runs: [{ id: 1, status: 'completed', conclusion: build.conclusion, display_title: `build ${requested}` }] })
  if (url.endsWith('/artifacts')) return Response.json({ artifacts: [{ id: 1, name: build.conclusion === 'success' ? 'html' : 'log', size_in_bytes: 1000 }] })
  return new Response(null, { status: 302, headers: { Location: 'https://blob.example/artifact' } })
}

globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input)
  if (url.startsWith('https://api.github.com/repos/p2hacks2026/pre-11/actions/')) return actions(url, init)
  if (url === 'https://blob.example/artifact') {
    const bytes = build.conclusion === 'success' ? await zip('app.html', html(build.mark, build.size)) : await zip('log.txt', new TextEncoder().encode('Error: check'))
    return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } })
  }
  if (init?.method === 'HEAD' && url.startsWith('https://raw.githubusercontent.com/') && build) return new Response(null)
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
    build = JSON.parse(request.headers.get('X-Check-Build') ?? 'null') ?? build
    return handle(request, env, ctx)
  },
}
