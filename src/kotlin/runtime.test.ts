import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { type KotlinProject, readProject } from './project.ts'
import { RUNTIME } from './build-html.ts'
import { myAppZip } from './testdata/my-app.ts'
import lang from './testdata/lang.kt?raw'
import template from './testdata/template.kt?raw'
import nav from './testdata/nav.kt?raw'

// Kotlin を動かす仕組み（runtime/）を、画面（DOM）なしで動かして確かめる。player.js（DOM との橋渡し）は含めない。

type Node = { tag: string; text?: unknown; style: Record<string, string | undefined>; children: Node[]; on: Record<string, () => void>; attrs: Record<string, unknown> }
type Started = { ok: boolean; reason?: string; detail?: string }
type Runtime = { startKotlin: (data: KotlinProject, ui: unknown) => Started }

// 仕組みの文字を、HTML に入れるのと同じ順でつなげて、1つの関数にする
const load = () => new Function(`${RUNTIME.slice(0, -1).join('\n')}\nreturn { startKotlin }`)() as Runtime

/** 待っている描き直し。flush で動かす */
const frames: (() => void)[] = []
const flush = () => frames.splice(0).forEach((frame) => frame())

beforeAll(() => {
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames[id - 1] = () => {}
  })
})
afterAll(() => vi.unstubAllGlobals())

function start(project: Partial<KotlinProject>) {
  let tree: Node[] = []
  const errors: string[] = []
  const logs: string[] = []
  const toasts: string[] = []
  const result = load().startKotlin(
    { sources: [], assets: {}, strings: {}, ...project },
    {
      patch: (children: Node[]) => (tree = children),
      showError: (text: string) => errors.push(text),
      log: (text: string) => logs.push(text),
      toast: (text: string) => toasts.push(text),
    },
  )
  const all = (nodes: Node[]): Node[] => nodes.flatMap((node) => [node, ...all(node.children)])
  const texts = () => all(tree).flatMap((node) => (node.text === undefined || node.text === null ? [] : [String(node.text)]))
  const button = (label: string) => {
    const found = all(tree).find((node) => node.on.click && all([node]).some((child) => child.text === label))
    if (!found) throw new Error(`ボタンが無い: ${label}`)
    frames.splice(0)
    found.on.click()
    flush()
  }
  return { result, errors, logs, toasts, texts, button, nodes: () => all(tree) }
}

const one = (text: string, name = 'Main.kt') => start({ sources: [{ name, text }] })

describe('Kotlin の言語の動き', () => {
  it('lang.kt の main の出力', () => {
    // 始まりの場所に main は数えないので、App から呼ぶ
    const source = lang.replace(/\r\n/g, '\n')
    const run = one(`${source}\n@Composable\nfun App() { LaunchedEffect(Unit) { main() }; Text("ok") }\n`, 'lang.kt')
    expect(run.errors).toEqual([])
    expect(run.logs).toMatchSnapshot()
  })
})

describe('最初の画面（決まり「Kotlin の取り込み」）', () => {
  it('Android Studio の新規プロジェクトの形（Activity から始まる）', () => {
    const run = start({ sources: [{ name: 'template.kt', text: template }], strings: { app_name: '見本の名前' } })
    expect(run.result).toEqual({ ok: true })
    expect(run.texts()).toEqual(expect.arrayContaining(['Hello Android!', '押した回数 0', 'オフ', '見本の名前']))
    run.button('押した回数 0')
    expect(run.texts()).toContain('押した回数 1')
  })

  it('zip: 画像と strings.xml の文字が出て、押すと画面が切り替わる', async () => {
    const project = await readProject('MyApp.zip', await myAppZip())
    const run = start(project)
    expect(run.result).toEqual({ ok: true })
    expect(run.texts()).toEqual(expect.arrayContaining(['ねこ図鑑', 'ようこそ、ゲスト さん', 'たま', 'グレイ']))
    expect(run.nodes().filter((node) => node.tag === 'img').map((node) => String(node.attrs.src).slice(0, 22))).toEqual(Array(3).fill('data:image/png;base64,'))
    run.button('グレイ')
    expect(run.texts()).toEqual(expect.arrayContaining(['5 歳', 'ごはんをあげる']))
    expect(run.errors).toEqual([])
  })

  it('始まりの場所は、Activity、fun App()、@Preview の順', () => {
    const app = 'fun App() { Text("App") }'
    const preview = '@Preview\n@Composable\nfun P() { Text("Preview") }'
    const activity = 'class MainActivity : ComponentActivity() { override fun onCreate(b: Bundle?) { setContent { Text("Activity") } } }'
    expect(one([preview, app, activity].join('\n')).texts()).toEqual(['Activity'])
    expect(one([preview, app].join('\n')).texts()).toEqual(['App'])
    expect(one(preview).texts()).toEqual(['Preview'])
  })

  it('始まりの場所が無い時は no_entry（main だけでも同じ）', () => {
    expect(one('fun main() { println("x") }').result).toMatchObject({ ok: false, reason: 'no_entry' })
  })

  it('いくつものファイルで、ほかのファイルの関数と infix を使える', () => {
    const run = start({
      sources: [
        { name: 'a/App.kt', text: 'package x\nfun App() { Text("${3 plus2 4}") }' },
        { name: 'a/Util.kt', text: 'package x\ninfix fun Int.plus2(o: Int) = this + o' },
      ],
    })
    expect(run.texts()).toEqual(['7'])
  })

  it('最初に1回だけ動く処理の分も、その場で描き終える', () => {
    const run = one('fun App() { var s by remember { mutableStateOf("前") }\n LaunchedEffect(Unit) { s = "後" }\n Text(s) }')
    expect(run.texts()).toEqual(['後'])
  })
})

describe('最初の画面が出る前のエラー', () => {
  const failed = (text: string) => {
    const result = one(text, 'app/src/Main.kt').result
    expect(result).toMatchObject({ ok: false, reason: 'error' })
    return result.detail
  }

  it('書き方の間違いは、ファイルの名前と行が出る', () => {
    expect(failed('fun App() {\n  Text("a"\n}')).toMatch(/^Main\.kt の 3 行目：/)
  })

  it('2つ目のファイルの間違いは、そのファイルの名前と行が出る', () => {
    const run = start({ sources: [{ name: 'A.kt', text: 'fun App() {}' }, { name: 'B.kt', text: '\nfun x( {' }] })
    expect(run.result.detail).toMatch(/^B\.kt の 2 行目：/)
  })

  it('実行のエラー', () => {
    expect(failed('fun App() {\n  val x = 1 / 0\n  Text("$x")\n}')).toBe('Main.kt の 2 行目：ArithmeticException（0 で割りました）')
  })

  it('終わらない繰り返しは、止める', () => {
    expect(failed('fun App() {\n  while (true) {}\n}')).toContain('処理が長すぎます')
  })

  it('中身の無い繰り返しや、大きすぎる数でも、止まる', () => {
    const body = (line: string) => failed(`fun App() {\n  ${line}\n}`)
    expect(body('for (i in 1..2000000000) { }')).toContain('処理が長すぎます')
    expect(body('(1..2000000000).map { it }')).toContain('処理が長すぎます')
    expect(body('val a = IntArray(2000000000)')).toContain('処理が長すぎます')
    expect(body('listOf(1).chunked(0)')).toContain('1 以上')
    expect(body('"abc".chunked(0)')).toContain('1 以上')
    expect(body('"abc".repeat(2000000000)')).toContain('大きすぎる文字')
  })

  it('大きい範囲の first や random は、広げずに答える', () => {
    const run = one('fun App() { val r = 1..2000000000\n Text("${r.first()} ${r.last()} ${r.count()} ${r.random() > 0}") }')
    expect(run.texts()).toEqual(['1 2000000000 2000000000 true'])
  })

  it('XML で作った画面は、動かせない', () => {
    expect(failed('class MainActivity : ComponentActivity() { override fun onCreate(b: Bundle?) { setContentView(R.layout.main) } }')).toContain('setContentView')
  })

  it('画面を作らない Activity は、動かせない', () => {
    expect(failed('class MainActivity : ComponentActivity()')).toContain('画面が出ませんでした')
  })
})

describe('最初の画面が出た後のエラー', () => {
  it('エラーの文が出て、画面は押す前のまま（途中まで変えた分も、描き直さない）', () => {
    const run = one('fun App() {\n  var n by remember { mutableStateOf(0) }\n  Text("n=$n")\n  Button(onClick = { n++\n val x = 1 / 0 }) { Text("割る") }\n}')
    run.button('割る')
    expect(run.errors).toEqual(['Main.kt の 5 行目：ArithmeticException（0 で割りました）'])
    expect(run.texts()).toContain('n=0')
  })
})

describe('Android の公式サンプルにある書き方', () => {
  it('LocalView を見て、ステータスバーの色を変える所は飛ばす', () => {
    const run = one(`
fun App() {
  val view = LocalView.current
  if (!view.isInEditMode) {
    SideEffect { (view.context as Activity).window.statusBarColor = Color.Red.toArgb() }
  }
  Button(onClick = {
    view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
    view.playSoundEffect(SoundEffectConstants.CLICK)
  }) { Text("ok") }
}`)
    expect(run.result).toEqual({ ok: true })
    run.button('ok')
    expect(run.errors).toEqual([])
    expect(run.texts()).toEqual(['ok'])
  })

  it('Spring と、Filled だけで書くアイコン', () => {
    const run = one(`
fun App() {
  val moving = Modifier.animateContentSize(animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessLow))
  Row(modifier = moving) {
    Icon(imageVector = Filled.Add, contentDescription = null)
    Icon(imageVector = AutoMirrored.Filled.ArrowBack, contentDescription = null)
  }
}`)
    expect(run.errors).toEqual([])
    expect(run.texts()).toEqual(['+', '←'])
  })

  it('同じ名前を自分で決めている時は、そちらを使う', () => {
    const run = one('object Filled { val Add = "自分の" }\nfun App() { Text(Filled.Add) }')
    expect(run.texts()).toEqual(['自分の'])
  })
})

describe('送れる箱の中の子は、縮めない', () => {
  const shrink = (box: string) => {
    const run = one(`fun App() { ${box} }`)
    expect(run.errors).toEqual([])
    return run.nodes().filter((node) => node.style.overflow === 'hidden').map((node) => node.style.flexShrink)
  }
  const card = 'Card { Text("a") }'

  it('LazyColumn、LazyRow、verticalScroll、horizontalScroll', () => {
    expect(shrink(`LazyColumn { items(2) { ${card} } }`)).toEqual(['0', '0'])
    expect(shrink(`LazyRow { item { ${card} } }`)).toEqual(['0'])
    expect(shrink(`Column(modifier = Modifier.verticalScroll(rememberScrollState())) { ${card} }`)).toEqual(['0'])
    expect(shrink(`Row(modifier = Modifier.horizontalScroll(rememberScrollState())) { ${card} }`)).toEqual(['0'])
  })

  it('LazyVerticalGrid の行は、中身の高さのまま', () => {
    const run = one(`fun App() { LazyVerticalGrid(columns = GridCells.Fixed(2)) { items(2) { ${card} } } }`)
    expect(run.nodes().find((node) => node.style.display === 'grid')?.style.gridAutoRows).toBe('max-content')
  })

  it('送る向きに「いっぱい」を付けた子も、中身の大きさのまま', () => {
    const filled = (box: string) => {
      const run = one(`fun App() { ${box} }`)
      const style = run.nodes().find((node) => node.style.overflow === 'hidden')?.style
      return [style?.flex, style?.flexShrink]
    }
    const tall = 'Card(modifier = Modifier.fillMaxHeight()) { Text("a") }'
    const wide = 'Card(modifier = Modifier.fillMaxWidth()) { Text("a") }'
    expect(filled(`LazyColumn { item { ${tall} } }`)).toEqual([undefined, '0'])
    expect(filled(`Column(modifier = Modifier.verticalScroll(rememberScrollState())) { ${tall} }`)).toEqual([undefined, '0'])
    expect(filled(`LazyRow { item { ${wide} } }`)).toEqual([undefined, '0'])
    // 孫の指定で、途中の入れ物に付いた分も戻る
    const deep = one('fun App() { LazyColumn { item { Card { Row { Box(modifier = Modifier.fillMaxHeight()) } } } } }')
    expect(deep.nodes().map((node) => node.style.flex).filter((flex) => flex === '1 1 0px')).toEqual([])
    // 送らない箱では、今まで通り、残りを分け合う
    expect(filled(`Column { ${tall} }`)).toEqual(['1 1 0px', undefined])
  })

  it('送れない箱と、weight を付けた子は、そのまま', () => {
    expect(shrink(`Column { ${card} }`)).toEqual([undefined])
    expect(shrink('LazyColumn { item { Card(modifier = Modifier.weight(1f)) { Text("a") } } }')).toEqual([undefined])
  })
})

describe('画面の移りを知らせる（決まり「移った先の画面」の Kotlin の版）', () => {
  const sent: unknown[] = []
  const open = (frameName = '', source = nav) => {
    sent.length = 0
    vi.stubGlobal('name', frameName)
    vi.stubGlobal('parent', { postMessage: (data: unknown, target: string) => sent.push([data, target]) })
    return one(source.replace(/\r\n/g, '\n'))
  }
  const tell = (screen: string) => [{ kind: 'pre-11:html-frame', screen }, '*']

  it('cart へ移ると /cart、戻ると / を、1回ずつ知らせる', () => {
    const run = open()
    expect(run.errors).toEqual([])
    expect(run.texts()).toEqual(['ホーム画面', 'カートへ', '商品3へ'])
    expect(sent).toEqual([])
    run.button('カートへ')
    expect(run.texts()).toContain('カート画面')
    expect(sent).toEqual([tell('/cart')])
    run.button('戻る')
    expect(run.texts()).toContain('ホーム画面')
    expect(sent).toEqual([tell('/cart'), tell('/')])
  })

  it('同じ行き先のまま描き直した時は、知らせない', () => {
    const run = open()
    run.button('カートへ')
    run.button('もう一度カート')
    expect(sent).toEqual([tell('/cart')])
    run.button('戻る')
    expect(sent).toEqual([tell('/cart')])
    run.button('戻る')
    expect(sent).toEqual([tell('/cart'), tell('/')])
  })

  it('引数のある行き先は、「?」から後ろを除いた path にする', () => {
    const run = open()
    run.button('商品3へ')
    expect(run.texts()).toContain('商品 3')
    expect(sent).toEqual([tell('/detail/3')])
    run.button('戻る')
    expect(sent).toEqual([tell('/detail/3'), tell('/')])
  })

  it('枠の名前 pre-11:screen:/cart で、cart から始まる。知らせは送らず、戻ると始まりの行き先', () => {
    const run = open('pre-11:screen:/cart')
    expect(run.texts()).toContain('カート画面')
    expect(sent).toEqual([])
    run.button('戻る')
    expect(run.texts()).toContain('ホーム画面')
    expect(sent).toEqual([tell('/')])
  })

  it('名前が、改行で、ほかの語と並んでいても読める。引数のある行き先からも始まる', () => {
    expect(open('pre-11:hash:#a\npre-11:screen:/cart').texts()).toContain('カート画面')
    expect(open('pre-11:screen:/detail/7\npre-11:hash:#a').texts()).toContain('商品 7')
  })

  it('無い行き先と「/」と、形の違う path は、始まりの行き先から（落ちない）', () => {
    for (const frameName of ['pre-11:screen:/nope', 'pre-11:screen:/', 'pre-11:screen:/home', 'pre-11:screen:/a/../cart', 'pre-11:screen:/detail/%zz', 'pre-11:screen:cart', 'pre-11:screen:', 'ふつうの名前']) {
      const run = open(frameName)
      expect(run.errors).toEqual([])
      expect(run.texts()).toContain('ホーム画面')
      expect(sent).toEqual([])
    }
  })

  it('NavHost を使わない画面は、何も知らせない', () => {
    const run = open('', 'fun App() { var n by remember { mutableStateOf(0) }\n Button(onClick = { n++ }) { Text("n=$n") } }')
    run.button('n=0')
    expect(run.texts()).toEqual(['n=1'])
    expect(sent).toEqual([])
  })

  it('path の形が合わない行き先へ移っても、知らせない（画面は移る）', () => {
    const run = open('', 'fun App() { val nav = rememberNavController()\n NavHost(nav, "home") { composable("home") { Button(onClick = { nav.navigate("a b") }) { Text("行く") } }\n composable("a b") { Text("空白あり") } } }')
    run.button('行く')
    expect(run.texts()).toEqual(['空白あり'])
    expect(sent).toEqual([])
  })
})
