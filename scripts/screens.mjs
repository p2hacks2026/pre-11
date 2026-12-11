// 今の画面の「写し」（スクリプトの無い HTML 1枚ずつ）を作る。この道具で、この道具の画面をレビューするため。
// 使い方: node scripts/screens.mjs [出す先のフォルダ]（何も付けない時は .wrangler/screens。git に入らない）
// 手元のサーバーを立て、見本のデータを入れ、パソコンに入っている Chrome か Edge を画面無しで動かして、8つの画面を写す。
// 見本のデータは、動かすたびに作る一時の置き場所に入れて、終わったら消す（手元の D1 と R2 には、混ざらない）。
// ブラウザの場所が違う時は、CHROME_PATH で教える。道具は足していない（ブラウザとは、CDP を WebSocket で話す）。
// 同じコードからは同じ写しになるように、場の番号・合言葉・時刻・ホストの名前は、決めた文字に置き換える。
// あわせて、押して動かせる HTML（live-home.html と live-review.html。作り方は scripts/live/）も作る。
// main に入ると、CI（.github/workflows/screens.yml）が、これを動かして、screens ブランチに置く。

import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = resolve(process.argv[2] ?? join(root, '.wrangler', 'screens'))

/** 写しを撮る幅（決まり「HTML の置き方」の「PC の幅」と同じ大きさ） */
const SIZE = { width: 1280, height: 800 }
/** 見本の名前（本当の名前は入れない） */
const [A, B, C] = ['見本A', '見本B', '見本C']
/** 置き換えた後の、決めた文字 */
const FIXED = { placeId: 'sampleplace00001', password: 'sample01', origin: 'https://review.example', iso: '2026-12-05T03:00:00.000Z', when: '12月5日 12:00' }
const NAME_KEY = 'pre-11:name'

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
/** 画面が出そろった目印。selector に合う物が count 個以上 */
const has = (selector, count = 1) => [selector, count]

// ---- ブラウザ ----

function findBrowser() {
  const windows = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]
    .filter(Boolean)
    .flatMap((base) => [join(base, 'Google/Chrome/Application/chrome.exe'), join(base, 'Microsoft/Edge/Application/msedge.exe')])
  const found = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ...windows,
  ].find((path) => path && existsSync(path))
  if (!found) throw new Error('Chrome も Edge も見つかりません。CHROME_PATH に、ブラウザの場所を入れてください')
  return found
}

/** ブラウザを画面無しで立てて、CDP でつなぐ */
async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'screens-'))
  const child = spawn(
    findBrowser(),
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  const address = await new Promise((done, fail) => {
    let log = ''
    const timer = setTimeout(() => fail(new Error(`ブラウザが立ちません\n${log}`)), 30_000)
    child.stderr.on('data', (chunk) => {
      log += chunk
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(log)
      if (!match) return
      clearTimeout(timer)
      done(match[1])
    })
    child.on('error', fail)
    child.on('exit', (code) => fail(new Error(`ブラウザが終わりました（${code}）\n${log}`)))
  })

  const socket = new WebSocket(address)
  await new Promise((done, fail) => {
    socket.onopen = done
    socket.onerror = () => fail(new Error('ブラウザにつながりません'))
  })
  const waiting = new Map()
  let id = 0
  // ブラウザが途中で落ちた時に、返事を待ち続けないようにする
  let lost = false
  const disconnected = () => new Error('ブラウザとのつながりが切れました')
  socket.onclose = () => {
    lost = true
    for (const one of waiting.values()) one.fail(disconnected())
    waiting.clear()
  }
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    const one = waiting.get(message.id)
    if (!one) return
    waiting.delete(message.id)
    if (message.error) one.fail(new Error(`${one.method}: ${message.error.message}`))
    else one.done(message.result)
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((done, fail) => {
      if (lost) return fail(disconnected())
      id += 1
      waiting.set(id, { method, done, fail })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })

  async function close() {
    const ended = new Promise((done) => (child.exitCode === null ? child.once('exit', done) : done()))
    await Promise.race([send('Browser.close').catch(() => {}), wait(2000)])
    await Promise.race([ended, wait(5000)])
    child.kill()
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
    } catch {
      // 一時のフォルダが消せなくても、写しはできている
    }
  }
  return { send, close }
}

/** 何も覚えていない、新しいタブを1つ開く。name を渡すと、その名前を入れた端末になる */
async function openTab(browser, name) {
  const { browserContextId } = await browser.send('Target.createBrowserContext')
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank', browserContextId })
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true })
  const send = (method, params) => browser.send(method, params, sessionId)
  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] })
  // GitHub の画面は、鍵の有る無し（手元の .dev.vars）にかかわらず、「ログインしていない」の見た目にする
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `
      try { ${name ? `localStorage.setItem(${JSON.stringify(NAME_KEY)}, ${JSON.stringify(name)})` : ''} } catch {}
      const realFetch = window.fetch.bind(window)
      window.fetch = (input, init) => String(input?.url ?? input).includes('/api/github/session')
        ? Promise.resolve(Response.json({ configured: true, loggedIn: false }))
        : realFetch(input, init)
    `,
  })
  const run = async (fn, ...args) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`,
      awaitPromise: true,
      returnByValue: true,
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }
  return {
    run,
    goto: (url) => send('Page.navigate', { url }),
    close: () => browser.send('Target.disposeBrowserContext', { browserContextId }),
  }
}

/** 画面が出そろって、動きが終わり、中身が変わらなくなるまで待つ。ready は、出そろった目印（[選ぶ式, 要る数] の並び） */
async function settle(tab, ready, label) {
  const until = Date.now() + 60_000
  let before = ''
  let same = 0
  let last = ''
  while (Date.now() < until) {
    await wait(250)
    try {
      const now = await tab.run(async (marks) => {
        if (!marks.every(([selector, count]) => document.querySelectorAll(selector).length >= count)) return ''
        if ([...document.images].some((image) => !image.complete || image.naturalWidth === 0)) return ''
        await document.fonts.ready
        const moving = document.getAnimations().filter((one) => one.effect?.getComputedTiming().endTime !== Infinity)
        await Promise.all(moving.map((one) => one.finished.catch(() => {})))
        return document.body.innerHTML
      }, ready)
      same = now && now === before ? same + 1 : 0
      before = now
      if (same >= 3) return
    } catch (error) {
      // 開いている途中（サーバーが、読み込み直させた時など）は、もう一度
      last = String(error)
      same = 0
    }
  }
  throw new Error(`画面が出そろいません: ${label} ${last}`)
}

// ---- 見本のデータ ----

/** 見本の画面の絵（スマホの形。文字を入れないので、どのパソコンでも同じ絵になる）。fixed は、直した後の絵 */
async function drawScreen(tab, fixed) {
  const url = await tab.run((after) => {
    const canvas = document.createElement('canvas')
    canvas.width = 390
    canvas.height = 600
    const pen = canvas.getContext('2d')
    const box = (color, x, y, width, height) => {
      pen.fillStyle = color
      pen.fillRect(x, y, width, height)
    }
    box('#f4f2ec', 0, 0, 390, 600)
    box('#4a56a6', 0, 0, 390, 72)
    box('#ffffff', 20, 30, 140, 14)
    // 直した後は、帯の下のボタンの色が目立つ色に変わる（詳細の「前」「後」で、すぐ見える上の方に置く）
    box(after ? '#e8603c' : '#dedcd5', 45, 92, 300, 64)
    box(after ? '#ffffff' : '#c4c2bb', 135, 118, 120, 12)
    for (const top of [184, 312, 440]) {
      box('#ffffff', 20, top, 350, 112)
      box('#c9cbe0', 36, top + 18, 76, 76)
      box('#4b4f6b', 128, top + 24, 180, 14)
      box('#b4b6c8', 128, top + 52, 220, 9)
      box('#b4b6c8', 128, top + 70, 160, 9)
    }
    return canvas.toDataURL('image/png')
  }, fixed)
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
}

/** 手元の /api/ を呼んで、見本の場を作る */
async function makeSample(origin, before, after) {
  const call = async (method, path, name, body, headers = {}) => {
    const response = await fetch(`${origin}${path}`, { method, headers: { 'X-Name': encodeURIComponent(name), ...headers }, body })
    if (!response.ok) throw new Error(`見本を入れられません: ${method} ${path} → ${response.status} ${await response.text()}`)
    return response.json()
  }
  const image = (fileName) => ({ 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent(fileName) })
  const { placeId } = await call('POST', '/api/places', A, before, image('見本の画面.png'))
  const base = `/api/places/${placeId}`
  const json = (method, path, name, value) => call(method, `${base}${path}`, name, JSON.stringify(value), { 'Content-Type': 'application/json' })
  const line = (color, width, ...points) => ({ color, width, points })
  const put = (name, x, y, word) => json('POST', '/notices', name, { lines: [line('#e8603c', 4, [x, y], [x, y])], word, versionNumber: 1 })

  await put(A, 46, 36, '一覧の見出しが、小さくて読みにくい')
  await put(B, 72, 50.7, 'この余白を、少し詰めたい')
  await put(C, 50, 20.7, '上のボタンが、背景に埋もれて見つけにくい')
  await put(B, 82, 6, '上の帯に、戻るボタンがほしい')

  await json('POST', '/notices/1/answers', B, { word: 'もう一回り大きくしてみます' })
  await call('POST', `${base}/notices/1/bangs`, B)
  await json('POST', '/notices/1/memo', C, { lines: [line('#4a56a6', 4, [15, 30], [45, 70], [85, 25]), line('#e8603c', 4, [20, 80], [80, 80])] })
  await json('PUT', '/notices/2/work', C, { working: true })
  await json('POST', '/notices/3/answers', A, { word: '目立つ色にするのが良さそう' })
  await call('POST', `${base}/notices/3/bangs`, A)

  const place = await (await fetch(`${origin}${base}`)).json()
  await call('POST', `${base}/versions`, B, after, { ...image('見本の画面_直した後.png'), 'X-Solve': '3', 'X-Base-Version': '1' })
  return { placeId, password: place.password }
}

// ---- 写し ----

/** 場の番号・合言葉・時刻・ホストの名前を、決めた文字に置き換える対の一覧 */
const swapsFor = (sample, origin) => [
  [sample.placeId, FIXED.placeId],
  [sample.password, FIXED.password],
  [origin, FIXED.origin],
]

const swapAll = (text, swaps) =>
  swaps
    .reduce((now, [from, to]) => now.replaceAll(from, to), text)
    .replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, FIXED.iso)
    .replace(/\d{1,2}月\d{1,2}日 \d{2}:\d{2}/g, FIXED.when)

/** 出ている文字を先に置き換える。長さの違う文字のまま、電球とカードの線を引かないように */
async function swapShownText(tab, swaps) {
  await tab.run(
    (pairs, when) => {
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        const now = pairs.reduce((text, [from, to]) => text.replaceAll(from, to), node.data).replace(/\d{1,2}月\d{1,2}日 \d{2}:\d{2}/g, when)
        if (now !== node.data) node.data = now
      }
      window.dispatchEvent(new Event('resize'))
    },
    swaps,
    FIXED.when,
  )
}

/** 今の画面を、CSS と画像を中に入れた、スクリプトの無い HTML にする（ページの中で動く） */
async function snapshot() {
  const dataUrl = async (url) => {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`読めないファイルがあります: ${url}`)
    const blob = await response.blob()
    return new Promise((done) => {
      const reader = new FileReader()
      reader.onload = () => done(reader.result)
      reader.readAsDataURL(blob)
    })
  }
  // CSS は、この画面で使っているファイルの分だけ入れる。ほかの画面の CSS を直した時に、この写しまで変わらないように
  // （変わると、「最新を取り込む」の「中身が同じ」が効かない）
  const classes = new Set([...document.querySelectorAll('*')].flatMap((element) => [...element.classList]))
  const selectors = (rules) => [...rules].flatMap((rule) => [rule.selectorText ?? '', ...selectors(rule.cssRules ?? [])])
  const used = (sheet) => {
    const names = selectors(sheet.cssRules).flatMap((selector) => [...selector.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((match) => match[1]))
    return names.length === 0 || names.some((name) => classes.has(name))
  }
  let css = [...document.styleSheets]
    .filter(used)
    .map((sheet) => [...sheet.cssRules].map((rule) => rule.cssText).join('\n'))
    .join('\n')
  // 電球とカードをつなぐ線は、写した幅で測った物。カードが画面の下に並ぶ幅では、本物と同じく出さない（review-page.module.css）
  css += '\n@media not ((min-width: 900px) and (orientation: landscape)) { [data-part="bulb-links"] { display: none; } }'
  for (const [found, , url] of [...css.matchAll(/url\((["']?)(?!data:|#)([^"')]+)\1\)/g)]) css = css.replaceAll(found, `url("${await dataUrl(url)}")`)

  const body = document.body.cloneNode(true)
  // 入れた文字や選んだ印は、属性に書かないと、写しに残らない
  const live = [...document.body.querySelectorAll('input, textarea, select')]
  body.querySelectorAll('input, textarea, select').forEach((field, index) => {
    const from = live[index]
    if (from.type === 'checkbox' || from.type === 'radio') field.toggleAttribute('checked', from.checked)
    else if (from.tagName === 'TEXTAREA') field.textContent = from.value
    else if (from.tagName === 'SELECT') [...field.options].forEach((option, i) => option.toggleAttribute('selected', from.options[i].selected))
    else if (from.type !== 'file' && from.value) field.setAttribute('value', from.value)
  })
  body.querySelectorAll('script').forEach((script) => script.remove())
  // 行き先は、写しのファイルの名前にする。写しをタブで並べると、リンクで行き来できる（決まり「リンクで移る」）
  const screens = { '/': 'home', '/name': 'name', '/new': 'new', '/github': 'github', '/help': 'help' }
  for (const link of body.querySelectorAll('a[href^="/"]')) {
    const path = new URL(link.getAttribute('href'), location.origin).pathname
    const review = /^\/review\/[^/]+(\/history|\/detail\/\d+)?$/.exec(path)
    const word = screens[path] ?? (review && (review[1] ? review[1].split('/')[1] : 'review'))
    if (word) link.setAttribute('href', `${word}.html`)
  }
  for (const image of body.querySelectorAll('img[src]')) {
    const src = image.getAttribute('src')
    if (!src.startsWith('data:')) image.setAttribute('src', await dataUrl(src))
  }
  return { css, body: body.outerHTML }
}

/** 写しが、ほかのファイルを読まず、毎回変わる文字を持たない事を確かめる */
function checkCopy(word, html, secrets) {
  const bad = [
    [/<(script|iframe|link)\b/i, 'スクリプト・枠・外のファイル'],
    [/\ssrc="(?!data:)/i, '中に入れていない画像'],
    [/url\((?!\s*["']?(data:|#))/i, 'CSS の外のファイル'],
    [/localhost|127\.0\.0\.1/, '手元のホストの名前'],
  ].find(([pattern]) => pattern.test(html))
  if (bad) throw new Error(`${word}.html に、入ってはいけない物があります: ${bad[1]}`)
  if (secrets.some((value) => value && html.includes(value))) throw new Error(`${word}.html に、置き換え忘れがあります`)
}

// ---- 動く HTML ----

/** 手元のサーバーの返事（場・履歴・版のファイル）を、動く HTML に入れる見本のデータにする。毎回変わる文字は、置き換える */
async function readSample(origin, sample, swaps) {
  const read = async (path) => {
    const response = await fetch(`${origin}${path}`)
    if (!response.ok) throw new Error(`見本を読めません: ${path} → ${response.status}`)
    return response
  }
  const place = await (await read(`/api/places/${sample.placeId}`)).json()
  const { rows } = await (await read(`/api/places/${sample.placeId}/history`)).json()
  const files = []
  for (const version of place.versions) {
    const response = await read(version.fileUrl)
    files.push(`data:${response.headers.get('Content-Type')};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}`)
  }
  const swapped = JSON.parse(swapAll(JSON.stringify({ place, history: rows }), swaps))
  swapped.place.versions.forEach((version, index) => (version.fileUrl = files[index]))
  return swapped
}

/** 動く HTML（live-home.html と live-review.html）を作り、開いて画面が出る事を確かめる */
async function buildLive(state, browser, origin, sample, swaps) {
  const dataFile = join(state, 'live.json')
  writeFileSync(dataFile, JSON.stringify({ sample: await readSample(origin, sample, swaps), origin: FIXED.origin, name: A }))
  const built = spawnSync(process.execPath, [join(root, 'scripts/live/build.mjs'), dataFile, outDir], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  })
  if (built.status !== 0) throw new Error('動く HTML を作れません')
  for (const [file, ready] of [
    ['live-home.html', [has('[data-screen="home"]')]],
    ['live-review.html', [has('[data-part="bulb"]', 3)]],
  ]) {
    const tab = await openTab(browser, null)
    await tab.goto(pathToFileURL(join(outDir, file)).href)
    await settle(tab, ready, file)
    await tab.close()
  }
}

async function main(state) {
  const wrangler = join(root, 'node_modules/wrangler/bin/wrangler.js')
  const migrate = spawnSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'pre-11-db', '--local', '--persist-to', state], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, CI: 'true' },
  })
  if (migrate.status !== 0) throw new Error(`見本の表を作れません\n${migrate.stdout}${migrate.stderr}`)

  // サーバー（vite.config.ts）にも、同じ置き場所を使わせる
  process.env.SCREENS_STATE = state
  const server = await createServer({ root, logLevel: 'error', server: { port: 5199 } })
  let browser
  try {
    await server.listen()
    const origin = new URL(server.resolvedUrls.local[0]).origin
    browser = await launch()

    // 初めて開く時は、サーバーが部品を作り直して、画面を読み込み直す事があるので、先に1回開いておく
    const studio = await openTab(browser, A)
    await studio.goto(`${origin}/help`)
    await settle(studio, [has('[data-screen="help"]')], '準備')
    const before = await drawScreen(studio, false)
    const after = await drawScreen(studio, true)
    const sample = await makeSample(origin, before, after)
    await studio.goto(`${origin}/review/${sample.placeId}`)
    await settle(studio, [has('[data-part="bulb"]')], '準備')
    await studio.close()

    const review = `/review/${sample.placeId}`
    // [画面の語, 写しの題（画面の <title> と同じ）, 行き先, 出そろった目印, 入れておく名前, 写す前に押す物]
    // レビューの場のカードは、しまって出るので、「ぜんぶ開く」を押してから写す
    const openAll = '[data-part="open-all"]'
    const screens = [
      ['name', '名前を入れる', '/name', [has('[data-screen="name"]')], null],
      ['home', 'はじめ', '/', [has('[data-screen="home"]')], A],
      ['new', '新しく始める', '/new', [has('[data-screen="new"]')], A],
      ['github', 'GitHub から選ぶ', '/github', [has('[data-screen="github"] a[data-part="login"]')], A],
      ['help', '使い方', '/help', [has('[data-screen="help"]')], A],
      ['review', 'レビューの場', review, [has('[data-part="bulb-link"]', 3)], A, openAll],
      ['detail', '気づきの詳細', `${review}/detail/3`, [has('[data-screen="detail"] img', 2), has('[data-part="bulb-link"]', 3)], A, openAll],
      ['history', '変更の履歴', `${review}/history`, [has('[data-part="row"]', 10)], A],
    ]

    mkdirSync(outDir, { recursive: true })
    const swaps = swapsFor(sample, origin)
    for (const [word, title, path, ready, name, press] of screens) {
      const tab = await openTab(browser, name)
      await tab.goto(`${origin}${path}`)
      if (press) {
        await settle(tab, [has(press), has('[data-part="bulb"]', 3)], word)
        await tab.run((selector) => document.querySelector(selector).click(), press)
      }
      await settle(tab, ready, word)
      await swapShownText(tab, swaps)
      await settle(tab, ready, word)
      const { css, body } = await tab.run(snapshot)
      await tab.close()

      const html = swapAll(
        `<!doctype html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>${title}</title>\n<style>\n${css}\n</style>\n</head>\n${body}\n</html>\n`,
        swaps,
      )
      checkCopy(word, html, [sample.placeId, sample.password, origin])
      writeFileSync(join(outDir, `${word}.html`), html)
      console.log(`${word}.html（${Math.ceil(Buffer.byteLength(html) / 1024)}KB）`)
    }
    await buildLive(state, browser, origin, sample, swaps)
    console.log(`写しを置いた所: ${outDir}`)
  } finally {
    await browser?.close()
    await server.close()
  }
}

const state = mkdtempSync(join(tmpdir(), 'screens-state-'))
let failed = false
try {
  await main(state)
} catch (error) {
  console.error(error)
  failed = true
}
try {
  rmSync(state, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
} catch {
  // 一時のフォルダが消せなくても、写しはできている
}
process.exit(failed ? 1 : 0)
