// アプリの画面を、CSS・JS・画像を中に入れた HTML 1枚にする。Node だけで動く（足す道具は無し）。
// 使い方: node single-html.mjs <アプリのフォルダ> <出すファイル>
//   START_URL … アプリに見せる最初の URL（初めは /）。空にすると、URL と履歴の差し替えを入れない
//   BUILD_DIR … 空なら、アプリの Vite で、1枚にする向けの指定を重ねて組み立てる。
//               Vite でない時だけ、組み立てが出た先（アプリのフォルダから数えた場所）を入れる
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, extname, join, posix, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/** この道具で置ける大きさの上限 */
const MAX_BYTES = 75 * 1024 * 1024

const TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
}

// 枠の外とのやり取りの印（shared/frame.ts の FRAME_MESSAGE と、FRAME_SCREEN_NAME の「pre-11:screen:」と同じ。この物は、外の物を使えないので、写してある）

// ---- ここから、ブラウザの中で動く物（文字にして HTML に入れる。外の物を使わない） ----

/**
 * この道具は、HTML の版を閉じた枠の中の blob: の URL で動かす。そのままだと、
 * 端末の覚え書き（localStorage など）に触れると失敗し、URL で画面を選ぶアプリはどの画面にも合わず、白い画面になる。
 * blob: の時だけ、覚え書きと、React Router（6 以上）が読む URL と履歴（document.defaultView）を、メモリの中の物にする
 */
export function frameShim(start) {
  if (location.protocol !== 'blob:') return
  const names = ['localStorage', 'sessionStorage']
  for (const name of names) {
    try {
      void window[name].length
    } catch {
      const memory = new Map()
      Object.defineProperty(window, name, {
        configurable: true,
        value: {
          getItem: (key) => memory.get(String(key)) ?? null,
          setItem: (key, value) => void memory.set(String(key), String(value)),
          removeItem: (key) => void memory.delete(String(key)),
          clear: () => memory.clear(),
          key: (index) => [...memory.keys()][index] ?? null,
          get length() {
            return memory.size
          },
        },
      })
    }
  }
  try {
    void document.cookie
  } catch {
    const jar = new Map()
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => [...jar].map(([name, value]) => (name ? `${name}=${value}` : value)).join('; '),
      set: (text) => {
        const [pair, ...options] = String(text).split(';')
        const equals = pair.indexOf('=')
        const name = pair.slice(0, Math.max(equals, 0)).trim()
        const gone = options.some((option) => {
          const [key, value = ''] = option.split('=')
          const word = key.trim().toLowerCase()
          return (word === 'max-age' && Number(value) <= 0) || (word === 'expires' && Date.parse(value) <= Date.now())
        })
        if (gone) jar.delete(name)
        else jar.set(name, pair.slice(equals + 1).trim())
      },
    })
  }
  if (!start) return

  // 移った先の画面のタブ（枠の名前に「pre-11:screen:/cart」）は、その path からアプリを開く
  const named = /^pre-11:screen:(\/[^\n]*)/.exec(String(window.name ?? ''))
  if (named) start = named[1]
  const origin = 'http://app.invalid'
  const stack = [{ url: new URL(start, origin).href, state: null }]
  let index = 0
  // アプリの中の URL の path が変わったら、枠の外へ知らせる（枠の外が、移った先の画面のタブを作る・替える）。? と # の違いだけの時は、知らせない
  let told = new URL(stack[0].url).pathname
  const tell = () => {
    const path = new URL(stack[index].url).pathname
    if (path === told) return
    told = path
    try {
      if (window.parent && window.parent !== window) window.parent.postMessage({ kind: 'pre-11:html-frame', screen: path }, '*')
    } catch {
      // 知らせられない時は、知らせない
    }
  }
  const now = () => new URL(stack[index].url)
  const next = (url) => (url === undefined || url === null ? stack[index].url : new URL(url, now()).href)
  const fakeHistory = {
    get state() {
      return stack[index].state
    },
    get length() {
      return stack.length
    },
    scrollRestoration: 'auto',
    pushState(state, _title, url) {
      const entry = { url: next(url), state }
      stack.splice(++index, stack.length, entry)
      tell()
    },
    replaceState(state, _title, url) {
      stack[index] = { url: next(url), state }
      tell()
    },
    go(delta) {
      const to = index + (delta || 0)
      if (to === index || to < 0 || to >= stack.length) return
      index = to
      tell()
      setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate', { state: stack[index].state })))
    },
    back() {
      this.go(-1)
    },
    forward() {
      this.go(1)
    },
  }
  const fakeLocation = {
    assign: (url) => fakeHistory.pushState(null, '', url),
    replace: (url) => fakeHistory.replaceState(null, '', url),
    reload: () => location.reload(),
    toString: () => now().href,
  }
  for (const key of ['href', 'origin', 'protocol', 'host', 'hostname', 'port', 'pathname', 'search', 'hash']) {
    Object.defineProperty(fakeLocation, key, { enumerable: true, get: () => now()[key] })
  }
  const view = new Proxy(window, {
    get(target, key) {
      if (key === 'location') return fakeLocation
      if (key === 'history') return fakeHistory
      const value = target[key]
      // addEventListener などは、本物の window で呼ばないと失敗する（大文字で始まる物は、型なのでそのまま）
      return typeof value === 'function' && typeof key === 'string' && /^[a-z]/.test(key) ? value.bind(target) : value
    },
  })
  Object.defineProperty(document, 'defaultView', { configurable: true, get: () => view })
}

// ---- ここまで ----

/** アプリの Vite で、JS を1つ、CSS を1つにまとめて組み立てる。アプリの vite の設定は、そのまま読まれる */
export async function viteBuild(appDir, outDir) {
  const require = createRequire(join(resolve(appDir), 'package.json'))
  const packageFile = require.resolve('vite/package.json')
  const entry = require(packageFile).exports['.']
  const main = typeof entry === 'string' ? entry : (entry.import?.default ?? entry.import ?? entry.default)
  const { build } = await import(pathToFileURL(join(dirname(packageFile), main)).href)

  const oneFile = {
    name: 'screens-one-file',
    enforce: 'post',
    // 後から読む画面（lazy）も、1つの JS に入れる
    outputOptions(options) {
      delete options.manualChunks
      if (this.meta.rolldownVersion) {
        delete options.advancedChunks
        delete options.inlineDynamicImports
        options.codeSplitting = false
      } else {
        options.inlineDynamicImports = true
      }
      return options
    },
  }
  // アプリの側で「写しを作る時だけ」を分けたい時の印（import.meta.env.VITE_SCREENS）
  process.env.VITE_SCREENS = '1'
  const before = process.cwd()
  process.chdir(appDir)
  try {
    await build({
      base: '/',
      logLevel: 'warn',
      plugins: [oneFile],
      build: {
        outDir: resolve(before, outDir),
        emptyOutDir: true,
        assetsInlineLimit: 1024 * 1024 * 1024,
        cssCodeSplit: false,
        modulePreload: { polyfill: false },
        sourcemap: false,
      },
    })
  } finally {
    process.chdir(before)
  }
}

const attributesOf = (text) =>
  Object.fromEntries(
    [...text.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']),
  )

const quoted = (value) => `"${value.replaceAll('"', '&quot;')}"`

const tagOf = (name, attributes) =>
  `<${name}${Object.entries(attributes)
    .map(([key, value]) => ` ${key}=${quoted(value)}`)
    .join('')}>`

/** 属性の値だけを書き換える。名前の大文字や、終わりの / は、もとのまま */
const rewriteAttributes = (text, change) =>
  text.replaceAll(/([^\s"'=/>]+)(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g, (all, key, equals, double, single, bare) => {
    const value = double ?? single ?? bare
    const to = change(key.toLowerCase(), value)
    return to === value ? all : `${key}${equals}${quoted(to)}`
  })

const escapePattern = (text) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')

// 中身を入れる間の目印（コメントなので、置き換えの対象にならない）
const SHIM_HERE = '<!--screens:shim-->'
const TAIL_HERE = '<!--screens:tail-->'

const isOutside = (ref) => /^(https?:)?\/\//i.test(ref)

/** index.html を探す深さ（組み立てが出たフォルダから数えたフォルダの段。直下は 0 段、a/b/c/ は 3 段） */
const ENTRY_DEPTH = 3

/**
 * 組み立てが出たフォルダの中で、index.html のある所を返す。
 * 直下にあればそこ。無ければ、浅い方から ENTRY_DEPTH 段まで探す。1 段目は、まず client/（Cloudflare の Vite プラグインは、
 * 画面を client/ に出す）。同じ深さに index.html のあるフォルダが 1 つだけの時、そこ。いくつもある時と、見つからない時は、
 * 読んで分かる文で失敗する（文に出すのは、組み立てた物の中からの場所だけ）
 */
export function entryDirOf(buildDir) {
  // ふつうのファイルだけ（フォルダと、組み立てた物の外を指すリンクは、index.html として認めない。今までの、ファイルの一覧と同じ）
  // 読めないフォルダは、無い物として飛ばす（Node の例外には、手元の場所が入るため）
  const has = (dir) => {
    try {
      return lstatSync(join(dir, 'index.html'), { throwIfNoEntry: false })?.isFile() === true
    } catch {
      return false
    }
  }
  if (!existsSync(buildDir)) throw new Error('組み立てが出る場所がありません（BUILD_DIR の指定を確かめてください）')
  if (has(buildDir)) return buildDir
  // 次の段のフォルダ（リンクは辿らない。node_modules と、. で始まるフォルダの中は見ない）
  const below = (rels) =>
    rels.flatMap((rel) => {
      try {
        return readdirSync(join(buildDir, rel), { withFileTypes: true })
          .filter((one) => one.isDirectory() && one.name !== 'node_modules' && !one.name.startsWith('.'))
          .map((one) => posix.join(rel, one.name))
          .sort()
      } catch {
        return []
      }
    })
  let level = ['']
  for (let depth = 1; depth <= ENTRY_DEPTH; depth++) {
    level = below(level)
    if (depth === 1 && level.includes('client') && has(join(buildDir, 'client'))) return join(buildDir, 'client')
    const found = level.filter((rel) => has(join(buildDir, rel)))
    if (found.length === 1) return join(buildDir, found[0])
    if (found.length > 1) {
      const shown = found.slice(0, 10).join(', ')
      throw new Error(`組み立てた物の中に、index.html のあるフォルダが複数あり、どれを使うか決められません: ${shown}${found.length > 10 ? ' ほか' : ''}`)
    }
  }
  const names = readdirSync(buildDir).slice(0, 10).join(', ')
  throw new Error(`組み立てた物の中に、index.html が見つかりません。出た物: ${names || '（何も出ていません）'}（${ENTRY_DEPTH} 段の深さまで探しました）`)
}

/** 組み立てが出たフォルダ（index.html のある所。直下に無い時は、中の client/ など）を、HTML 1枚にする。external は、中に入れられなかった外の URL */
export function toSingleHtml(outDir, { startUrl = '/' } = {}) {
  const buildDir = entryDirOf(outDir)
  const files = new Set(
    readdirSync(buildDir, { recursive: true, withFileTypes: true })
      .filter((one) => one.isFile())
      .map((one) => relative(buildDir, join(one.parentPath, one.name)).split(sep).join('/')),
  )
  const read = (file) => readFileSync(join(buildDir, file), 'utf8')
  const external = new Set()
  const sprites = new Set()
  /** 中に入れた script のファイル */
  const embedded = new Set()

  const dataUrl = (file) => `data:${TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'};base64,${readFileSync(join(buildDir, file)).toString('base64')}`
  // <symbol> を持つ SVG（絵の寄せ集め）は、data: では <use> から読めないので、HTML の中に置いて # だけで指す
  const isSprite = (file) => file.endsWith('.svg') && read(file).includes('<symbol')

  /** HTML と CSS に書かれた行き先が、組み立てた物の中のファイルなら、その場所を返す */
  const find = (ref, from = '') => {
    if (isOutside(ref)) external.add(ref)
    if (!ref || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref)) return null
    const [, path, hash = ''] = /^([^?#]*)(?:\?[^#]*)?(#.*)?$/s.exec(ref)
    let file = path.startsWith('/') ? path.slice(1) : posix.join(from, path)
    try {
      file = decodeURI(file)
    } catch {
      // 形の崩れた % は、そのまま探す
    }
    return files.has(file) ? { file, hash } : null
  }
  const inlineRef = (ref, from) => {
    const found = find(ref, from)
    if (!found) return ref
    if (found.hash && isSprite(found.file)) {
      sprites.add(found.file)
      return found.hash
    }
    return dataUrl(found.file) + found.hash
  }

  const inlineUrls = (css, from) =>
    css.replaceAll(/url\(\s*(["']?)(.*?)\1\s*\)/g, (all, _quote, ref) => {
      const to = inlineRef(ref, from)
      return to === ref ? all : `url("${to}")`
    })
  const inlineCss = (css, from = '', parents = []) => {
    // @import した CSS は、その中の物も入れてから、data: にする（後ろに付く条件は、そのまま残る）
    const imported = css.replaceAll(/@import\s+(?:url\(\s*(["']?)(.*?)\1\s*\)|(["'])(.*?)\3)/g, (all, _q, inUrl, _p, plain) => {
      const found = find(inUrl ?? plain, from)
      if (!found || parents.includes(found.file)) return all
      const inner = inlineCss(read(found.file), posix.dirname(found.file), [...parents, found.file])
      return `@import url("data:text/css;charset=utf-8;base64,${Buffer.from(inner).toString('base64')}")`
    })
    return inlineUrls(imported, from).replaceAll(/<\/(style)/gi, '<\\/$1')
  }

  /** JS の中の書き方（"/logo.png" など）と、組み立てた物の中のファイルの対応 */
  const names = new Map()
  for (const file of files) {
    if (/\.(html?|m?js|css|map)$/i.test(file)) continue
    for (const name of [`/${file}`, `./${file}`, ...(file.includes('/') ? [file] : [])]) {
      names.set(name, file)
      names.set(encodeURI(name), file)
    }
  }
  const namePattern = names.size && new RegExp(`(?<=["'\`(])(${[...names.keys()].map(escapePattern).join('|')})(?:\\?[^"'\`()#\\s]*)?(?=["'\`)#])`, 'g')
  /** JS の中の文字が、組み立てた物の中のファイルを指していたら、中身に置き換える */
  const inlineJs = (code) => {
    if (!namePattern) return code
    return code.replace(namePattern, (ref, name, offset, whole) => {
      const file = names.get(name)
      if (whole[offset + ref.length] === '#' && isSprite(file)) {
        sprites.add(file)
        return ''
      }
      return dataUrl(file)
    })
  }
  /** ファイルの JS を HTML の中に入れる時に、<script> が途中で終わらないようにする */
  const closed = (code) => code.replaceAll(/<\/(script)/gi, '<\\/$1').replaceAll('<!--', '\\x3C!--')

  const later = []
  // コメントと、script・style（中身ごと）と、ほかのタグ。コメントや script の中の文字は、タグと数えない
  const token = /<!--[\s\S]*?-->|<(script|style)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/\1\s*>|<(\/body|!doctype|[a-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi
  let source = read('index.html')
  const after = {}
  let end = source.length
  for (const m of source.matchAll(token)) {
    const name = m[4]?.toLowerCase()
    if (name === '/body') end = m.index
    else if (name && (name !== 'meta' || /charset/i.test(m[5]))) after[name] ??= m.index + m[0].length
  }
  const at = after.meta ?? after.head ?? after.html ?? after['!doctype'] ?? 0
  source = `${source.slice(0, at)}${SHIM_HERE}${source.slice(at, end)}${TAIL_HERE}${source.slice(end)}`
  let html = source.replace(token, (all, block, blockAttributes, body, single, singleAttributes) => {
    if (block?.toLowerCase() === 'style') return `<style${blockAttributes}>${inlineCss(body)}</style>`
    if (block) {
      const { src, crossorigin: _c, integrity: _i, defer, ...rest } = attributesOf(blockAttributes)
      if (src === undefined) return /json|importmap/i.test(rest.type ?? '') ? all : `<script${blockAttributes}>${inlineJs(body)}</script>`
      const found = find(src)
      if (!found) return all
      embedded.add(found.file)
      const script =`${tagOf('script', rest)}${closed(inlineJs(read(found.file)))}</script>`
      // 中に入れた script には defer が効かないので、終わりに回す
      if (defer === undefined || rest.type === 'module') return script
      later.push(script)
      return ''
    }
    if (!single) return all
    const name = single.toLowerCase()
    if (name === 'link') {
      const attributes = attributesOf(singleAttributes.replace(/\/\s*$/, ''))
      const rel = (attributes.rel ?? '').toLowerCase()
      const found = find(attributes.href ?? '')
      if (!found) return all
      if (rel === 'stylesheet') {
        const media = attributes.media ? ` media="${attributes.media}"` : ''
        return `<style${media}>${inlineCss(read(found.file), posix.dirname(found.file))}</style>`
      }
      if (/preload|prefetch|manifest/.test(rel)) return ''
      return tagOf('link', { ...attributes, href: inlineRef(attributes.href) })
    }
    const media = /^(img|source|video|audio)$/.test(name)
    const drawn = name === 'use' || name === 'image'
    const changed = rewriteAttributes(singleAttributes, (key, value) => {
      if (key === 'style') {
        // 属性の中の &quot; などは、引用符に戻してから探す
        const css = value.replaceAll(/&(?:quot|#34);/g, '"').replaceAll(/&(?:apos|#39);/g, "'")
        const to = inlineUrls(css, '')
        return to === css ? value : to
      }
      if (media && (key === 'src' || key === 'poster')) return inlineRef(value)
      if (media && key === 'srcset') return value.replaceAll(/(^|,)(\s*)([^\s,]+)/g, (_all, comma, space, ref) => comma + space + inlineRef(ref))
      if (drawn && (key === 'href' || key === 'xlink:href')) return inlineRef(value)
      return value
    })
    return changed === singleAttributes ? all : `<${single}${changed}>`
  })

  const shim = `<script>(${frameShim})(${JSON.stringify(startUrl).replaceAll('<', '\\u003c')})</script>`
  const hidden = [...sprites].map(
    (file) => `<div aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden;visibility:hidden">${read(file).replace(/<\?xml[^>]*\?>/, '')}</div>`,
  )
  html = html.replace(SHIM_HERE, () => shim).replace(TAIL_HERE, () => [...hidden, ...later].join(''))

  // 後から読む JS が残っていると、枠の中では読めない
  const left = [...files].filter((file) => /\.m?js$/i.test(file) && !embedded.has(file) && html.includes(posix.basename(file)))
  return { html, external: [...external], left }
}

async function main() {
  const [appDir, outFile] = process.argv.slice(2)
  if (!appDir || !outFile) throw new Error('使い方: node single-html.mjs <アプリのフォルダ> <出すファイル>')
  const startUrl = process.env.START_URL ?? '/'
  if (startUrl && !startUrl.startsWith('/')) throw new Error(`START_URL は / で始めます: ${startUrl}`)
  let buildDir = process.env.BUILD_DIR ? join(appDir, process.env.BUILD_DIR) : null
  let temporary = null
  try {
    if (!buildDir) {
      temporary = mkdtempSync(join(tmpdir(), 'screens-'))
      buildDir = temporary
      await viteBuild(appDir, buildDir)
    }
    const { html, external, left } = toSingleHtml(buildDir, { startUrl })
    const bytes = Buffer.byteLength(html)
    if (bytes > MAX_BYTES) throw new Error(`HTML が大きすぎます（${Math.ceil(bytes / 1024 / 1024)}MB。置けるのは 75MB まで）`)
    for (const url of external) console.log(`::warning::外の URL は、中に入れていません: ${url}`)
    for (const file of left) console.log(`::warning::後から読む JS は、中に入っていません: ${file}`)
    mkdirSync(dirname(resolve(outFile)), { recursive: true })
    writeFileSync(outFile, html)
    console.log(`HTML 1枚にしました（${Math.ceil(bytes / 1024)}KB）`)
  } finally {
    if (temporary) rmSync(temporary, { recursive: true, force: true })
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main()
