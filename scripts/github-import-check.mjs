// GitHub から取り込んで、場を作る・版を足す道（Web のアプリの組み立ての受け口も）を、Workers の中で動かして確かめる。
// 使い方: node scripts/github-import-check.mjs
// 流れの扱い（FixedLengthStream と DigestStream）は Workers にしか無いので、テスト（Node）では通らない道があるため。
// 手元の D1・R2 には混ざらず（一時の置き場所）、GitHub にもつながない。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unstable_dev } from 'wrangler'
import { html } from './github-import-check-html.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const temp = mkdtempSync(join(tmpdir(), 'github-import-check-'))
const config = join(temp, 'wrangler.json')
const worker = join(root, 'scripts/github-import-check-worker.mjs')
writeFileSync(
  config,
  JSON.stringify({
    name: 'github-import-check',
    main: worker,
    compatibility_date: /"compatibility_date":\s*"([^"]+)"/.exec(readFileSync(join(root, 'wrangler.jsonc'), 'utf8'))[1],
    d1_databases: [{ binding: 'DB', database_name: 'check', database_id: 'check', migrations_dir: join(root, 'migrations') }],
    r2_buckets: [{ binding: 'FILES', bucket_name: 'check' }],
    // 試しの値（本物の鍵ではない）
    vars: { GITHUB_BUILD_TOKEN: 'check' },
  }),
)

const bytes = (text) => new TextEncoder().encode(text)
const gitSha = (body) => createHash('sha1').update(`blob ${body.byteLength}\0`).update(body).digest('hex')
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Uint8Array(200_000).map((_, i) => i % 251)])
const layout = bytes(JSON.stringify({ width: 375, height: 812, parts: [{ tag: 'p', text: 'x', x: 0, y: 0, w: 10, h: 10 }] }))

let base = ''
let failed = 0

/** 画面のファイルを送る。github を付けると、GitHub から取り込んだ物として送る（sha と size は、偽物の GitHub の答え） */
async function send(path, file, { type = 'text/html', map = false, github = null, headers = {}, from = null } = {}) {
  const name = type === 'text/html' ? 'index.html' : 'top.png'
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    signal: AbortSignal.timeout(30_000),
    headers: {
      'Content-Type': type,
      'X-File-Name': name,
      'X-Name': 'check',
      ...(type === 'text/html' ? { 'X-Html-Width': 'phone' } : {}),
      ...(map ? { 'X-Layout-Length': String(layout.byteLength) } : {}),
      ...(github
        ? {
            Cookie: 'github_login=check',
            'X-Github-Repo': 'me%2Fapp',
            'X-Github-Branch': 'main',
            'X-Github-Path': encodeURIComponent(from ?? name),
            // フォルダ（終わりが /）の時、GitHub は一覧（配列）を返す
            'X-Check-Github': JSON.stringify(from?.endsWith('/') ? [] : { size: file.byteLength, sha: gitSha(file), ...github }),
          }
        : {}),
      ...headers,
    },
    body: map ? new Blob([layout, file]) : file,
  })
  return { status: response.status, body: await response.json() }
}

async function check(label, run) {
  try {
    await run()
    console.log(`OK   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`NG   ${label}: ${error.name === 'TimeoutError' ? '返事が返らない' : error.message}`)
  }
}

function expect(result, status, error) {
  if (result.status !== status || (error && result.body.error !== error)) throw new Error(`${result.status} ${JSON.stringify(result.body)}`)
  return result.body
}

/** 置いたファイルが、送った物と同じ中身か */
async function same(placeId, number, file) {
  const response = await fetch(`${base}/api/places/${placeId}/versions/${number}/file`, { signal: AbortSignal.timeout(30_000) })
  if (!Buffer.from(await response.arrayBuffer()).equals(Buffer.from(file))) throw new Error('置いた中身が違う')
}

/** 場を作って、置いた中身まで確かめる */
async function create(file, options) {
  const { placeId } = expect(await send('/api/places', file, options), 201)
  await same(placeId, 1, file)
  return placeId
}

/** 場に気づきを1つ置いて、版を足す（解決にする）時に要るヘッダーを返す */
async function withNotice(placeId) {
  const response = await fetch(`${base}/api/places/${placeId}/notices`, {
    method: 'POST',
    signal: AbortSignal.timeout(30_000),
    headers: { 'Content-Type': 'application/json', 'X-Name': 'check' },
    body: JSON.stringify({ lines: [{ color: '#000000', width: 4, points: [[1, 1], [1, 1]] }], word: '', versionNumber: 1 }),
  })
  if (!response.ok) throw new Error(`気づきを置けない: ${response.status}`)
  return { 'X-Solve': '1', 'X-Base-Version': '1' }
}

let dev
try {
  const migrate = spawnSync(process.execPath, [join(root, 'node_modules/wrangler/bin/wrangler.js'), 'd1', 'migrations', 'apply', 'check', '--local', '--persist-to', temp, '--config', config], {
    encoding: 'utf8',
    env: { ...process.env, CI: 'true' },
  })
  if (migrate.status !== 0) throw new Error(`表を作れない\n${migrate.stdout}${migrate.stderr}`)
  dev = await unstable_dev(worker, { config, persistTo: temp, local: true, logLevel: 'error', experimental: { disableExperimentalWarning: true } })
  base = `http://${dev.address}:${dev.port}`

  const github = {}
  let placeId = ''
  await check('GitHub の HTML（地図つき）で場を作る', async () => {
    placeId = await create(html('1つ目'), { map: true, github })
  })
  await check('GitHub の大きい HTML（地図つき、8MB）で場を作る', () => create(html('大きい', 8_000_000), { map: true, github }))
  await check('SHA-256 のリポジトリの HTML（地図つき）で場を作る', () => {
    const file = html('256')
    const sha = createHash('sha256').update(`blob ${file.byteLength}\0`).update(file).digest('hex')
    return create(file, { map: true, github: { sha } })
  })
  await check('GitHub の HTML（地図なし）で場を作る', () => create(html('地図なし'), { github }))
  await check('GitHub の画像で場を作る', () => create(png, { type: 'image/png', github }))
  await check('端末の HTML（地図つき）で場を作る', () => create(html('端末'), { map: true }))
  await check('端末の画像で場を作る', () => create(png, { type: 'image/png' }))
  await check('中身が GitHub と違う HTML（地図つき）は、409 と github_changed', async () => {
    expect(await send('/api/places', html('違う'), { map: true, github: { sha: '0'.repeat(40) } }), 409, 'github_changed')
  })
  await check('中身が GitHub と違う画像は、409 と github_changed', async () => {
    expect(await send('/api/places', png, { type: 'image/png', github: { sha: '0'.repeat(40) } }), 409, 'github_changed')
  })
  await check('最新を取り込む: 中身が違うと 409、合うと版が増える（HTML、地図つき）', async () => {
    if (!placeId) throw new Error('1つ目の場ができていない')
    const headers = await withNotice(placeId)
    const next = html('2つ目')
    expect(await send(`/api/places/${placeId}/versions`, next, { map: true, github: { sha: '0'.repeat(40) }, headers }), 409, 'github_changed')
    expect(await send(`/api/places/${placeId}/versions`, next, { map: true, github, headers }), 201)
    await same(placeId, 2, next)
  })
  await check('GitHub の Kotlin のフォルダで場を作り、同じ HTML は unchanged、違う HTML は版が増える（8MB、地図つき）', async () => {
    const options = { map: true, github, from: 'app/' }
    const first = html('Kotlin の前', 8_000_000)
    const { placeId: kotlin } = expect(await send('/api/places', first, options), 201)
    await same(kotlin, 1, first)
    const headers = await withNotice(kotlin)
    expect(await send(`/api/places/${kotlin}/versions`, first, { ...options, headers }), 409, 'unchanged')
    const next = html('Kotlin の後', 8_000_000)
    expect(await send(`/api/places/${kotlin}/versions`, next, { ...options, headers }), 201)
    await same(kotlin, 2, next)
  })
  await check('GitHub の Processing のスケッチのフォルダで場を作り、同じ HTML は unchanged、違う HTML は版が増える（8MB、地図つき）', async () => {
    const options = { map: true, github, from: 'sketch/', headers: { 'X-Github-Processing': '1' } }
    const first = html('Processing の前', 8_000_000)
    const { placeId: sketch } = expect(await send('/api/places', first, options), 201)
    await same(sketch, 1, first)
    const headers = { ...(await withNotice(sketch)), 'X-Github-Processing': '1' }
    expect(await send(`/api/places/${sketch}/versions`, first, { ...options, headers }), 409, 'unchanged')
    const next = html('Processing の後', 8_000_000)
    expect(await send(`/api/places/${sketch}/versions`, next, { ...options, headers }), 201)
    await same(sketch, 2, next)
  })
  await check('ログインしていなくても、公開のリポジトリの HTML（地図つき、8MB）で場を作れて、違う中身は 409', async () => {
    const source = (published) => ({
      'X-Github-Repo': 'me%2Fapp',
      'X-Github-Branch': 'main',
      'X-Github-Path': 'index.html',
      // ヘッダーには日本語を入れられないので、mark は英字
      'X-Check-Public': JSON.stringify(published),
    })
    const file = html('public', 8_000_000)
    const { placeId } = expect(await send('/api/places', file, { map: true, headers: source({ mark: 'public', size: 8_000_000 }) }), 201)
    await same(placeId, 1, file)
    expect(await send('/api/places', file, { map: true, headers: source({ mark: 'publik', size: 8_000_000 }) }), 409, 'github_changed')
    expect(await send('/api/places', file, { map: true, headers: source({ mark: 'public', size: 100 }) }), 409, 'github_changed')
    const headers = await withNotice(placeId)
    const next = html('public-next', 8_000_000)
    expect(await send(`/api/places/${placeId}/versions`, next, { map: true, headers: { ...source({ mark: 'public-next', size: 8_000_000 }), ...headers } }), 201)
    await same(placeId, 2, next)
  })

  /** 組み立てを頼んで、様子を1回聞く */
  const build = async (path, outcome) => {
    const headers = { 'Content-Type': 'application/json', 'X-Check-Build': JSON.stringify(outcome) }
    const asked = await fetch(`${base}/api/builds`, { method: 'POST', headers, body: JSON.stringify({ repo: 'me/app', branch: 'main', path }), signal: AbortSignal.timeout(30_000) })
    const { buildId } = expect({ status: asked.status, body: await asked.json() }, 200)
    const polled = await fetch(`${base}/api/builds/${buildId}`, { signal: AbortSignal.timeout(60_000) })
    return { buildId, ...(await polled.json()) }
  }
  for (const [label, size, path] of [['小さい', 0, 'small/'], ['8MB', 8_000_000, '/']]) {
    await check(`組み立て（${label}）: 成果物を受け取って読め、同じ HTML だけで場を作れる`, async () => {
      const file = html('built', size || undefined)
      const result = await build(path, { mark: 'built', size: size || undefined, conclusion: 'success' })
      if (result.status !== 'done') throw new Error(JSON.stringify(result))
      const response = await fetch(`${base}/api/builds/${result.buildId}/file`, { signal: AbortSignal.timeout(30_000) })
      if (!Buffer.from(await response.arrayBuffer()).equals(Buffer.from(file))) throw new Error('組み立ての結果の中身が違う')
      const headers = { 'X-Github-Build': result.buildId, 'X-Github-Repo': 'me%2Fapp', 'X-Github-Branch': 'main', 'X-Github-Path': encodeURIComponent(path) }
      const swapped = new Uint8Array(file)
      swapped[swapped.length - 1] ^= 1
      expect(await send('/api/places', swapped, { map: true, headers }), 400, 'bad_build')
      const { placeId } = expect(await send('/api/places', file, { map: true, headers }), 201)
      await same(placeId, 1, file)
    })
  }
  // GitHub の出どころが無い、移った先の画面のタブ（決まり「移った先の画面」の Kotlin の版と、ふつうの HTML の版）。元の版の印を R2 から測って比べる
  for (const [label, size] of [['小さい', 0], ['8MB', 8_000_000]]) {
    await check(`移った先の画面のタブ（GitHub の出どころ無し、${label}）: 同じ HTML だけで作れ、違う中身は bad_build。解決で版を足すと path を引き継ぐ`, async () => {
      const file = html('screen', size || undefined)
      const origin = await create(file, { map: true })
      const headers = { 'X-Screen': encodeURIComponent('/cart'), 'X-From-Place': origin, 'X-File-Name': encodeURIComponent('/cart') }
      const swapped = new Uint8Array(file)
      swapped[swapped.length - 1] ^= 1
      expect(await send('/api/places', swapped, { map: true, headers }), 400, 'bad_build')
      const { placeId } = expect(await send('/api/places', file, { map: true, headers }), 201)
      await same(placeId, 1, file)
      const read = await (await fetch(`${base}/api/places/${placeId}`, { signal: AbortSignal.timeout(30_000) })).json()
      const tab = read.tabs.find((one) => one.placeId === placeId)
      if (tab?.screen !== '/cart' || tab?.screenOf !== origin || read.versions[0].screen !== '/cart') throw new Error(`タブか版に path が付いていない: ${JSON.stringify([tab, read.versions[0]])}`)
      const solve = await withNotice(placeId)
      const added = await fetch(`${base}/api/places/${placeId}/versions`, {
        method: 'POST',
        signal: AbortSignal.timeout(30_000),
        headers: { 'Content-Type': 'text/html', 'X-File-Name': 'index.html', 'X-Name': 'check', 'X-Html-Width': 'phone', ...solve },
        body: html('screen2'),
      })
      if (added.status !== 201) throw new Error(`版を足せない: ${added.status} ${JSON.stringify(await added.json())}`)
      const after = await (await fetch(`${base}/api/places/${placeId}`, { signal: AbortSignal.timeout(30_000) })).json()
      if (after.versions[1]?.screen !== '/cart') throw new Error('版を足した後に、path を引き継いでいない')
    })
  }
  await check('組み立ての失敗: failed と、記録の文が返る', async () => {
    const result = await build('broken/', { conclusion: 'failure' })
    if (result.status !== 'failed' || result.error !== 'Error: check') throw new Error(JSON.stringify(result))
  })
} catch (error) {
  failed += 1
  console.error(error)
} finally {
  await dev?.stop()
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  } catch {
    // 一時のフォルダが消せなくても、確かめの結果は変わらない
  }
}
console.log(failed ? `${failed} 件がだめ` : '全部 OK')
process.exit(failed ? 1 : 0)
