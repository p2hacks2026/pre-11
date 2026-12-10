import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES, fileTypeOf, htmlContentType } from '../../shared/files.ts'
import { BEFORE_MEASURE, htmlParts } from '../pages/html-frame.ts'
import { KOTLIN_MESSAGE, readStartReport } from './check-start.ts'
import { parseStrings, readProject } from './project.ts'
import player from './runtime/player.js?raw'
import { makeZip as zip } from './testdata/make-zip.ts'
import { myAppZip } from './testdata/my-app.ts'
import { KotlinError, kotlinToVersionFile } from './to-version.ts'
import { TooLarge, listZip } from './zip.ts'

const file = (name: string, content: BlobPart) => new File([content], name)
const ok = async () => ({ ok: true }) as const
const message = (promise: Promise<unknown>) =>
  promise.then(
    () => 'できた',
    (error: unknown) => {
      expect(error).toBeInstanceOf(KotlinError)
      return (error as Error).message
    },
  )

describe('zip と .kt から、要る物を集める', () => {
  it('試験用の zip: Kotlin、画像、strings.xml を読み、test フォルダは読まない', async () => {
    const project = await readProject('MyApp.zip', await myAppZip())
    expect(project.sources.map((source) => source.name)).toEqual(['app/src/main/java/com/ex/myapp/MainActivity.kt', 'app/src/main/java/com/ex/myapp/ui/CatScreen.kt'])
    expect(project.strings).toEqual({ app_name: 'ねこ図鑑', hello: 'ようこそ、%1$s さん' })
    expect(Object.keys(project.assets).sort()).toEqual(['cat_gray', 'cat_gray.png', 'cat_orange', 'cat_orange.png', 'cats.json'])
  })

  it('build、test、androidTest のフォルダと、Mac の zip の付け足しは、読まない', async () => {
    const project = await readProject(
      'a.zip',
      await zip({
        'p/app/src/main/A.kt': 'fun App() {}',
        'p/app/build/B.kt': 'x',
        'p/app/src/test/C.kt': 'x',
        'p/app/src/androidTest/D.kt': 'x',
        // java/ より下の build や test は、パッケージの名前なので、読む
        'p/app/src/main/java/com/example/build/test/E.kt': 'x',
        '__MACOSX/p/._A.kt': 'x',
        'p/build.gradle.kts': 'x',
      }),
    )
    expect(project.sources.map((source) => source.name)).toEqual(['app/src/main/A.kt', 'app/src/main/java/com/example/build/test/E.kt'])
  })

  it('プロジェクトのフォルダの名前が test でも、読む', async () => {
    const project = await readProject('test.zip', await zip({ 'test/app/A.kt': 'fun App() {}', 'test/README.md': 'x' }))
    expect(project.sources.map((source) => source.name)).toEqual(['app/A.kt'])
  })

  it('.kt のファイル1つ', async () => {
    expect(await readProject('Main.kt', new TextEncoder().encode('fun App() {}\r\n'))).toEqual({ sources: [{ name: 'Main.kt', text: 'fun App() {}\n' }], assets: {}, strings: {} })
  })

  it('strings.xml は、言葉ごとの物より、既定（res/values/）を使う', async () => {
    const xml = (value: string) => `<resources><string name="hi">${value}</string></resources>`
    const project = await readProject('a.zip', await zip({ 'res/values/strings.xml': xml('こんにちは'), 'res/values-en/strings.xml': xml('Hello'), 'A.kt': '' }))
    expect(project.strings).toEqual({ hi: 'こんにちは' })
  })

  it('strings.xml の記号の書き方', () => {
    const xml = `<resources><!-- <string name="no">x</string> --><string name="a">A &amp; B\\n\\'C\\' &#9733;</string><string name="b">" 前後の空白 "</string></resources>`
    expect(parseStrings(xml)).toEqual({ a: "A & B\n'C' ★", b: ' 前後の空白 ' })
  })

  it('ほどいた中身が上限を超える時は、やめる', async () => {
    const [entry] = listZip(await zip({ 'a.txt': 'a'.repeat(1000) }))
    await expect(entry.read(999)).rejects.toBeInstanceOf(TooLarge)
    await expect(entry.read(1000)).resolves.toHaveLength(1000)
  })
})

describe('版にするファイル（決まり「Kotlin の取り込み」）', () => {
  it('HTML 1つになり、名前は選んだファイルの名前', async () => {
    const made = await kotlinToVersionFile(file('MyApp.zip', await zip({ 'A.kt': 'fun App() { Text("</script><!--") }' })), { check: ok })
    expect(made.name).toBe('MyApp.zip')
    expect(fileTypeOf(made)).toBe('text/html')
    const html = await made.text()
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(htmlContentType(new TextEncoder().encode(html))).toBe('text/html')
    // コードの中の </script> と <!-- で、HTML が切れない（<script> は、データ1つと、仕組み6つ）
    expect(html.match(/<\/script>/g)).toHaveLength(7)
    const data = /<script type="application\/json" id="kdata">(.*?)<\/script>/s.exec(html)?.[1] ?? ''
    expect(data).not.toContain('<')
    expect(JSON.parse(data).sources[0].text).toBe('fun App() { Text("</script><!--") }')
  })

  it('.kt が無い zip', async () => {
    expect(await message(kotlinToVersionFile(file('a.zip', await zip({ 'a.txt': 'x' })), { check: ok }))).toBe('Kotlin のファイル（.kt）が、見つかりません')
  })

  it('始まりの場所が無い', async () => {
    const check = async () => ({ ok: false, reason: 'no_entry', detail: '' }) as const
    expect(await message(kotlinToVersionFile(file('a.kt', 'val x = 1'), { check }))).toBe('画面を作る所（Activity、fun App()、@Preview の付いた関数）が、見つかりません')
  })

  it('最初の画面が出る前のエラー', async () => {
    const check = async () => ({ ok: false, reason: 'error', detail: 'a.kt の 1 行目：…' }) as const
    expect(await message(kotlinToVersionFile(file('a.kt', 'fun'), { check }))).toBe('この Kotlin は、動かせませんでした（a.kt の 1 行目：…）')
  })

  it('zip として読めない物', async () => {
    expect(await message(kotlinToVersionFile(file('a.zip', 'zip ではない'), { check: ok }))).toBe('この Kotlin は、動かせませんでした（a.zip を zip として読めません）')
  })

  it('上限より大きいファイル', async () => {
    const big = file('a.zip', 'x')
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 })
    expect(await message(kotlinToVersionFile(big, { check: ok }))).toBe('ファイルが大きすぎます')
  })
})

describe('枠からの知らせ', () => {
  it('印の語は、枠の中の仕組みと同じ', () => {
    expect(player).toContain(`kind: '${KOTLIN_MESSAGE}'`)
  })

  it('測る直前の合図は、足すスクリプトと、枠の中の仕組みで同じ', () => {
    for (const withSurvey of [false, true]) expect(String(htmlParts(new Uint8Array(1), withSurvey)[1])).toContain(`dispatchEvent(new Event('${BEFORE_MEASURE}'))`)
    expect(player).toContain(`addEventListener('${BEFORE_MEASURE}', unroll)`)
  })

  it('決めた形だけを読む', () => {
    expect(readStartReport({ kind: KOTLIN_MESSAGE, ok: true })).toEqual({ ok: true })
    expect(readStartReport({ kind: KOTLIN_MESSAGE, ok: false, reason: 'no_entry' })).toEqual({ ok: false, reason: 'no_entry', detail: '' })
    expect(readStartReport({ kind: 'pre-11:html-frame', scroll: 0 })).toBeNull()
    expect(readStartReport(null)).toBeNull()
  })
})
