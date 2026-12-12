// templates/screens/（ほかのリポジトリが写して使う型）の確かめ。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { frameShim, toSingleHtml, viteBuild } from '../templates/screens/single-html.mjs'

// アプリの Vite を探せるように、このリポジトリの node_modules の下に作る
const cache = fileURLToPath(new URL('../node_modules/.cache/', import.meta.url))
mkdirSync(cache, { recursive: true })
const work = mkdtempSync(join(cache, 'screens-test-'))
after(() => rmSync(work, { recursive: true, force: true }))

function write(folder, files) {
  const root = join(work, folder)
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true })
    writeFileSync(join(root, name), text)
  }
  return root
}

const png = 'data:image/png;base64,'
const base64 = (text) => Buffer.from(text).toString('base64')

describe('組み立てた物を HTML 1枚にする', () => {
  const dir = write('dist', {
    'index.html':
      '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="/icon.png">' +
      '<script type="module" crossorigin src="/assets/app.js"></script><link rel="stylesheet" crossorigin href="/assets/app.css">' +
      '<link rel="modulepreload" href="/assets/app.js"><script defer src="/old.js"></script>' +
      '<link rel="stylesheet" href="https://fonts.example.com/a.css"></head>' +
      '<body><div id="root"></div><!-- <script src="/assets/app.js"></script> --><img src="icon.png" srcset="/icon.png 2x" alt="a>b"></body></html>',
    'assets/app.js': 'const a="/icon.png",b=`/sprite.svg#star`,c="https://x.example.com/icon.png",d="</script><!--";fetch("/data.json")',
    'assets/app.css': '.a{background:url(../icon.png)}.b{background:url("/icon.png?v=2")}.c{mask:url(#m)}',
    'old.js': 'window.old=1',
    'icon.png': 'PNG',
    'sprite.svg': '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="star"></symbol></svg>',
    'data.json': '{}',
  })
  const { html, external, left } = toSingleHtml(dir, { startUrl: '/my-app' })

  it('script と CSS と画像が、中に入る。コメントの中は、そのまま', () => {
    assert.match(html, /<script type="module">const a="data:image\/png;base64,/)
    assert.equal(html.includes(`.a{background:url("${png}${base64('PNG')}")}`), true)
    assert.equal(html.includes(`.b{background:url("${png}${base64('PNG')}")}.c{mask:url(#m)}`), true)
    assert.match(html, /<img src="data:image\/png;base64,[^"]+" srcset="data:image\/png;base64,[^"]+ 2x" alt="a>b">/)
    assert.match(html, /<link rel="icon" href="data:image\/png;base64,/)
    assert.match(html, /fetch\("data:application\/json;base64,/)
    assert.equal(html.includes('modulepreload'), false)
    assert.equal(html.includes('<!-- <script src="/assets/app.js"></script> -->'), true)
    assert.deepEqual(left, [])
  })

  it('defer の script は、終わりに回す', () => {
    assert.match(html, /<script>window\.old=1<\/script><\/body>/)
  })

  it('外の URL は、そのまま残して、知らせる', () => {
    assert.equal(html.includes('c="https://x.example.com/icon.png"'), true)
    assert.deepEqual(external, ['https://fonts.example.com/a.css'])
  })

  it('JS の中の </script> と <!-- で、HTML が崩れない', () => {
    assert.equal(html.includes('d="<\\/script>\\x3C!--"'), true)
  })

  it('<symbol> を持つ SVG は、HTML の中に置いて、# だけで指す', () => {
    assert.equal(html.includes('b=`#star`'), true)
    assert.equal(html.includes('<symbol id="star">'), true)
  })

  it('差し替えのスクリプトは、文字の指定の後に入る', () => {
    assert.match(html, /<meta charset="utf-8"><script>\(function frameShim\(start\)/)
    assert.equal(html.includes('})("/my-app")</script>'), true)
  })
})

describe('JS の中に、HTML のような文字がある時', () => {
  const dir = write('tricky', {
    'index.html': '<!doctype html><html><head><script type="module" src="/app.js"></script><script><!--\nwindow.a=1\n//--></script></head></html>',
    'app.js': 'const page="<head><meta charset=utf-8></head><body></body>"',
  })
  const { html } = toSingleHtml(dir)

  it('差し込む場所を間違えない。もとから HTML にある短い script は、そのまま', () => {
    assert.match(html, /<head><script>\(function frameShim/)
    assert.equal(html.includes('const page="<head><meta charset=utf-8></head><body></body>"</script>'), true)
    assert.equal(html.includes('<script><!--\nwindow.a=1\n//--></script></head></html>'), true)
  })
})

describe('SVG と style 属性、CSS の @import', () => {
  const dir = write('refs', {
    'index.html':
      '<!doctype html><html><head><link rel="stylesheet" href="/css/main.css"></head><body>' +
      '<svg viewBox="0 0 1 1"><use href="/sprite.svg#star"/><image xlink:href="/hero.png" /></svg>' +
      `<div style="background-image:url('/hero.png')"></div><p style='background:url(&quot;/hero.png&quot;)'></p></body></html>`,
    'css/main.css': '@import "theme.css";@import url(print.css) print;.main{color:red}',
    'css/theme.css': '.theme{background:url(../hero.png)}',
    'css/print.css': '.print{color:black}',
    'sprite.svg': '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="star"></symbol></svg>',
    'hero.png': 'HERO',
  })
  const { html } = toSingleHtml(dir)
  const hero = `${png}${base64('HERO')}`
  const css = (text) => Buffer.from(/data:text\/css;charset=utf-8;base64,([A-Za-z0-9+/=]+)/.exec(text)[1], 'base64').toString()

  it('<use> と <image> と style 属性の絵が、中に入る。閉じ方は、そのまま', () => {
    assert.equal(html.includes(`<use href="#star"/><image xlink:href="${hero}" />`), true)
    assert.equal(html.includes('<symbol id="star">'), true)
    assert.equal(html.includes(`<div style="background-image:url(&quot;${hero}&quot;)"></div>`), true)
    assert.equal(html.includes(`<p style="background:url(&quot;${hero}&quot;)"></p>`), true)
    assert.equal(html.includes('<svg viewBox="0 0 1 1">'), true)
  })

  it('@import した CSS は、中の絵ごと入る。条件（print）は、残る', () => {
    const [theme, print] = html.split('@import ').slice(1)
    assert.equal(css(theme), `.theme{background:url("${hero}")}`)
    assert.equal(css(print), '.print{color:black}')
    assert.match(print, /^url\("data:text\/css;charset=utf-8;base64,[^"]+"\) print;\.main\{color:red\}/)
  })
})

describe('コメントや script の中の、HTML のような文字', () => {
  const dir = write('commented', {
    'index.html':
      '<!doctype html><!-- <meta charset="utf-8"> <head> --><html><head><script>const a=\'<meta charset="utf-8">\'</script></head>' +
      '<body></body></html><!-- </body> -->',
  })
  const { html } = toSingleHtml(dir)

  it('差し替えのスクリプトは、本物の <head> の後に入る', () => {
    assert.match(html, /<html><head><script>\(function frameShim/)
    assert.equal(html.includes('<!-- <meta charset="utf-8"> <head> -->'), true)
    assert.equal(html.includes(`<script>const a='<meta charset="utf-8">'</script>`), true)
    assert.equal(html.endsWith('<body></body></html><!-- </body> -->'), true)
  })
})

describe('分かれた JS が残る組み立て（BUILD_DIR）', () => {
  it('modulepreload にも書かれた JS は、中に入っていないと知らせる', () => {
    const dir = write('chunks', {
      'index.html':
        '<!doctype html><html><head><script type="module" src="/app.js"></script><link rel="modulepreload" href="/shared.js"></head></html>',
      'app.js': 'import "./shared.js"',
      'shared.js': 'console.log(1)',
    })
    assert.deepEqual(toSingleHtml(dir).left, ['shared.js'])
  })
})

describe('アプリの Vite で組み立てる', () => {
  it('後から読む画面と、その CSS と、画像が、1枚に入る', async () => {
    const app = write('app', {
      'package.json': '{"type":"module"}',
      'vite.config.js': 'export default { base: "./", build: { rolldownOptions: { output: { manualChunks: () => "x" } } } }',
      'index.html': '<!doctype html><html><head></head><body><script type="module" src="/main.js"></script></body></html>',
      'main.js': 'import "./main.css"\nimport photo from "./photo.png"\nconsole.log(photo, "/logo.png", import.meta.env.VITE_SCREENS)\nimport("./later.js")',
      'main.css': 'body { color: red }',
      'later.js': 'import "./later.css"\nconsole.log("後から読む画面")',
      'later.css': '.later { color: green }',
      'photo.png': 'P'.repeat(10000),
      'public/logo.png': 'LOGO',
    })
    const out = join(work, 'app-dist')
    await viteBuild(app, out)
    const { html, left } = toSingleHtml(out)
    assert.equal(html.includes('後から読む画面'), true)
    assert.equal(html.includes('.later'), true)
    assert.equal(html.includes(`${png}${base64('P'.repeat(10000))}`), true)
    assert.equal(html.includes(`${png}${base64('LOGO')}`), true)
    assert.equal(/<script[^>]*\ssrc=|<link[^>]*stylesheet|import\(["'`]\./.test(html), false)
    assert.deepEqual(left, [])
  })
})

describe('組み立てた物が、直下でなく中のフォルダに出る時（Cloudflare の Vite プラグイン）', () => {
  const page = (word) => `<!doctype html><html><head><script type="module" src="/assets/app.js"></script></head><body>${word}</body></html>`

  it('client/ に出た時は、client/ を1枚にする（Worker のフォルダは見ない）', () => {
    const dir = write('cf-client', {
      'client/index.html': page('client の画面'),
      'client/assets/app.js': 'console.log("client のコード")',
      'my_worker/index.js': 'export default {}',
      'my_worker/wrangler.json': '{}',
    })
    const { html } = toSingleHtml(dir)
    assert.equal(html.includes('client の画面'), true)
    assert.equal(html.includes('client のコード'), true)
    assert.equal(html.includes('export default'), false)
  })

  it('client/ が無くても、index.html のあるフォルダが 1 つだけなら、そこを1枚にする', () => {
    const dir = write('cf-one', { 'web/index.html': page('web の画面'), 'web/assets/app.js': 'console.log("web のコード")', 'server/index.js': 'x' })
    assert.equal(toSingleHtml(dir).html.includes('web のコード'), true)
  })

  it('直下に index.html がある時は、今まで通り、直下を使う（client/ があっても）', () => {
    const dir = write('cf-root', { 'index.html': page('直下の画面'), 'assets/app.js': 'console.log("直下のコード")', 'client/index.html': page('client の画面') })
    const { html } = toSingleHtml(dir)
    assert.equal(html.includes('直下の画面'), true)
    assert.equal(html.includes('client の画面'), false)
  })

  it('どこにも無い時は、読んで分かる文で失敗する（手元の場所は入れない）', () => {
    const dir = write('cf-none', { 'a/x.js': 'x', 'b/y.js': 'y' })
    assert.throws(() => toSingleHtml(dir), (error) => {
      assert.match(error.message, /組み立てた物の中に、index\.html が見つかりません。出た物: a, b/)
      assert.equal(error.message.includes(work), false)
      return true
    })
  })

  it('何も出ていない時と、index.html がフォルダの時も、読んで分かる文で失敗する', () => {
    const empty = write('cf-empty', { 'x/.keep': '' })
    rmSync(join(empty, 'x'), { recursive: true })
    assert.throws(() => toSingleHtml(empty), /出た物: （何も出ていません）/)
    const folder = write('cf-folder', { 'index.html/a.txt': 'x' })
    assert.throws(() => toSingleHtml(folder), /index\.html が見つかりません/)
  })

  it('組み立てが出る場所が無い時は、場所を書かずに失敗する', () => {
    assert.throws(() => toSingleHtml(join(work, 'nothing-here')), (error) => {
      assert.match(error.message, /組み立てが出る場所がありません/)
      assert.equal(error.message.includes(work), false)
      return true
    })
  })

  it('index.html のあるフォルダが複数あって client/ が無い時は、決められないので失敗する', () => {
    const dir = write('cf-many', { 'a/index.html': page('a'), 'b/index.html': page('b') })
    assert.throws(() => toSingleHtml(dir), /複数あり、どれを使うか決められません: a, b/)
  })

  it('2 段・3 段深い所に 1 つだけある時は、そこを1枚にする', () => {
    assert.equal(toSingleHtml(write('deep-2', { 'a/b/index.html': page('2 段の画面'), 'a/b/assets/app.js': 'console.log("2 段のコード")', 'server/index.js': 'x' })).html.includes('2 段のコード'), true)
    assert.equal(toSingleHtml(write('deep-3', { 'a/b/c/index.html': page('3 段の画面'), 'a/b/c/assets/app.js': 'console.log("3 段のコード")' })).html.includes('3 段のコード'), true)
  })

  it('浅い方が先: 3 段の物があっても、2 段の物があればそちらを使う。直下・client/ は、さらに先', () => {
    const shallow = write('deep-shallow', { 'a/b/index.html': page('浅い'), 'x/y/z/index.html': page('深い') })
    assert.equal(toSingleHtml(shallow).html.includes('浅い'), true)
    const client = write('deep-client', { 'client/index.html': page('client の画面'), 'web/index.html': page('web の画面') })
    assert.equal(toSingleHtml(client).html.includes('client の画面'), true)
  })

  it('同じ深さに 2 つある時は、決められないので失敗する。文には、組み立てた物の中からの場所が出る（手元の場所は出ない）', () => {
    const dir = write('deep-many', { 'a/b/index.html': page('1'), 'c/d/index.html': page('2'), 'e/index.html.txt': 'x' })
    assert.throws(() => toSingleHtml(dir), (error) => {
      assert.match(error.message, /複数あり、どれを使うか決められません: a\/b, c\/d/)
      assert.equal(error.message.includes(work), false)
      return true
    })
  })

  it('3 段より深い（4 段目の）所だけにある時は、見つからずに失敗する', () => {
    const dir = write('deep-4', { 'a/b/c/d/index.html': page('深すぎる') })
    assert.throws(() => toSingleHtml(dir), (error) => {
      assert.match(error.message, /index\.html が見つかりません。出た物: a（3 段の深さまで探しました）/)
      assert.equal(error.message.includes(work), false)
      return true
    })
  })

  it('node_modules と、. で始まるフォルダの中の index.html は、探さない', () => {
    const dir = write('deep-skip', { 'node_modules/x/index.html': page('道具'), '.cache/x/index.html': page('キャッシュ'), 'a/b/index.html': page('アプリ') })
    assert.equal(toSingleHtml(dir).html.includes('アプリ'), true)
  })

  it('コマンドでも、client/ に出た物を1枚にする（BUILD_DIR を入れた時）', () => {
    const app = write('cf-command', { 'out/client/index.html': page('コマンドの画面'), 'out/client/assets/app.js': 'x' })
    const script = fileURLToPath(new URL('../templates/screens/single-html.mjs', import.meta.url))
    const outFile = join(work, 'cf-command-out', 'app.html')
    const result = spawnSync(process.execPath, [script, app, outFile], { env: { ...process.env, BUILD_DIR: 'out' }, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(readFileSync(outFile, 'utf8').includes('コマンドの画面'), true)
  })
})

describe('コマンドとして動かす', () => {
  const app = write('command', { 'build/index.html': '<!doctype html><html><head></head><body>できた画面</body></html>' })
  const script = fileURLToPath(new URL('../templates/screens/single-html.mjs', import.meta.url))
  const run = (env) => spawnSync(process.execPath, [script, app, join(work, 'command-out', 'app.html')], { env: { ...process.env, ...env }, encoding: 'utf8' })

  it('BUILD_DIR を入れると、出た物をそのまま1枚にする', () => {
    const result = run({ BUILD_DIR: 'build', START_URL: '/' })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(readFileSync(join(work, 'command-out', 'app.html'), 'utf8').includes('できた画面'), true)
  })

  it('/ で始まらない START_URL は、断る', () => {
    const result = run({ BUILD_DIR: 'build', START_URL: 'my-app' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /START_URL は \/ で始めます/)
  })
})

describe('本物の React Router の履歴', () => {
  it('差し替えた URL を読んで、移って、戻れる', async () => {
    const events = new EventTarget()
    const window = {
      localStorage: { length: 0 },
      sessionStorage: { length: 0 },
      location: { origin: 'null', href: 'blob:http://example.test/1' },
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
    }
    class PopState extends Event {
      constructor(type, init) {
        super(type)
        this.state = init.state
      }
    }
    const names = { window, document: { cookie: '' }, location: { protocol: 'blob:' }, PopStateEvent: PopState }
    const before = Object.keys(names).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
    for (const [name, value] of Object.entries(names)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
    try {
      const { UNSAFE_createBrowserHistory: createBrowserHistory } = await import('react-router')
      frameShim('/my-app')
      const history = createBrowserHistory({ v5Compat: true })
      const seen = []
      const popped = new Promise((done) => {
        history.listen(({ action, location }) => {
          seen.push([action, location.pathname])
          if (action === 'POP') done()
        })
      })
      assert.equal(history.location.pathname, '/my-app')
      history.push('/my-app/about')
      assert.equal(history.location.pathname, '/my-app/about')
      history.go(-1)
      await popped
      assert.deepEqual(seen, [['PUSH', '/my-app/about'], ['POP', '/my-app']])
    } finally {
      for (const [name, descriptor] of before) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor)
        else delete globalThis[name]
      }
    }
  })
})

describe('枠の中の差し替え', () => {
  function frame(protocol, start, extra = {}) {
    const popped = []
    const denied = () => {
      throw new Error('SecurityError')
    }
    const window = {
      dispatchEvent: (event) => popped.push(event.state),
      addEventListener() {
        return this === window
      },
    }
    Object.assign(window, extra)
    Object.defineProperty(window, 'localStorage', { configurable: true, get: denied })
    Object.defineProperty(window, 'sessionStorage', { configurable: true, get: denied })
    const document = {}
    Object.defineProperty(document, 'cookie', { configurable: true, get: denied })
    const context = {
      window,
      document,
      location: { protocol },
      URL,
      Map,
      Date,
      Number,
      Proxy,
      Object,
      String,
      setTimeout: (run) => run(),
      PopStateEvent: class {
        constructor(_type, init) {
          this.state = init.state
        }
      },
    }
    vm.runInNewContext(`(${frameShim})(${JSON.stringify(start)})`, context)
    return { window, document, popped }
  }

  it('blob: でない時は、何もしない', () => {
    const { document } = frame('https:', '/')
    assert.equal(document.defaultView, undefined)
  })

  it('URL と履歴を、メモリの中の物にする', () => {
    const { document, popped } = frame('blob:', '/my-app')
    const view = document.defaultView
    assert.equal(view.location.pathname, '/my-app')
    view.history.replaceState({ idx: 0 }, '')
    view.history.pushState({ idx: 1 }, '', '/my-app/about?q=1#top')
    assert.deepEqual([view.location.pathname, view.location.search, view.location.hash], ['/my-app/about', '?q=1', '#top'])
    view.history.back()
    assert.equal(view.location.pathname, '/my-app')
    assert.deepEqual(popped, [{ idx: 0 }])
    // window の関数は、本物の window で呼ぶ
    assert.equal(view.addEventListener(), true)
  })

  it('アプリの中の URL の path が変わったら、枠の外へ知らせる。? と # だけの違いは、知らせない', () => {
    const told = []
    const { document } = frame('blob:', '/', { parent: { postMessage: (message, target) => told.push([message, target]) }, name: '' })
    const history = document.defaultView.history
    history.pushState(null, '', '/cart?id=1')
    history.pushState(null, '', '/cart?id=2#top')
    history.replaceState(null, '', '/cart')
    history.pushState(null, '', '/pay')
    history.go(-1)
    history.go(-1)
    history.go(-1)
    assert.deepEqual(
      told.map(([message]) => JSON.parse(JSON.stringify(message))),
      [
        { kind: 'pre-11:html-frame', screen: '/cart' },
        { kind: 'pre-11:html-frame', screen: '/pay' },
        { kind: 'pre-11:html-frame', screen: '/cart' },
        { kind: 'pre-11:html-frame', screen: '/' },
      ],
    )
    assert.equal(
      told.every(([, target]) => target === '*'),
      true,
    )
  })

  it('枠の名前が「pre-11:screen:/cart」の時は、その path からアプリを開く。知らせは、そこから先の path の変わりだけ', () => {
    const told = []
    const { document } = frame('blob:', '/', { parent: { postMessage: (message) => told.push(message) }, name: 'pre-11:screen:/cart\npre-11:hash:#top' })
    const view = document.defaultView
    assert.equal(view.location.pathname, '/cart')
    view.history.pushState(null, '', '/cart/item')
    assert.deepEqual(JSON.parse(JSON.stringify(told)), [{ kind: 'pre-11:html-frame', screen: '/cart/item' }])
  })

  it('外へ知らせられない時（親が自分自身、postMessage が無い）は、知らせずに、そのまま動く', () => {
    const { window, document } = frame('blob:', '/', {})
    assert.equal(window.parent, undefined)
    document.defaultView.history.pushState(null, '', '/cart')
    assert.equal(document.defaultView.location.pathname, '/cart')
  })

  it('触れない覚え書きと cookie は、メモリの中の物にする。START_URL が空なら、URL は差し替えない', () => {
    const { window, document } = frame('blob:', '')
    window.localStorage.setItem('a', 1)
    assert.equal(window.localStorage.getItem('a'), '1')
    assert.equal(window.sessionStorage.getItem('a'), null)
    assert.equal(document.cookie, '')
    assert.equal(document.defaultView, undefined)
  })

  it('cookie は、書いた物が、すぐ読める。期限を過ぎた指定で消える', () => {
    const { document } = frame('blob:', '/')
    document.cookie = 'lang=ja; path=/; max-age=3600'
    document.cookie = 'seen=a=b'
    assert.equal(document.cookie, 'lang=ja; seen=a=b')
    document.cookie = 'lang=; max-age=0'
    document.cookie = 'seen=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    assert.equal(document.cookie, '')
  })
})
