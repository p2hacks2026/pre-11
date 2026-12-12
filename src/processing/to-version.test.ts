import { describe, expect, it } from 'vitest'
import { MAX_FILE_BYTES, fileTypeOf } from '../../shared/files.ts'
import { makeZip as zip } from '../kotlin/testdata/make-zip.ts'
import { buildProcessingHtml, sketchSize } from './build-html.ts'
import { PROCESSING_MESSAGE, readStartReport } from './check-start.ts'
import { ProcessingError, findUnsupported, isProcessingFileName, processingFilesToVersionFile, processingToVersionFile, sketchFolderOf, stripCommentsAndStrings, zipIsProcessing } from './to-version.ts'

const file = (name: string, content: BlobPart) => new File([content], name)
const ok = async () => ({ ok: true }) as const
const message = (promise: Promise<unknown>) =>
  promise.then(
    () => 'できた',
    (error: unknown) => {
      expect(error).toBeInstanceOf(ProcessingError)
      return (error as Error).message
    },
  )
/** まとめた HTML に入った、スケッチの中身（pdata） */
async function dataOf(html: File): Promise<{ code: string; images: Record<string, string> }> {
  const found = /<script type="application\/json" id="pdata">([\s\S]*?)<\/script>/.exec(await html.text())
  return JSON.parse(found?.[1] ?? 'null')
}

describe('スケッチのフォルダの選び方', () => {
  it('.pde があるフォルダのうち、いちばん浅い物', () => {
    expect(sketchFolderOf(['a/b/deep/x.pde', 'top/x.pde', 'README.md'])).toBe('top/')
  })
  it('同じ深さにいくつもある時は、場所の名前の順で最初の物', () => {
    expect(sketchFolderOf(['zeta/z.pde', 'alpha/a.pde', 'beta/b.pde'])).toBe('alpha/')
  })
  it('zip のいちばん上に .pde がある時は、いちばん上（空の名前）', () => {
    expect(sketchFolderOf(['a.pde', 'sub/b.pde'])).toBe('')
  })
  it('.pde が無い時と、Mac の zip の付け足しだけの時は null', () => {
    expect(sketchFolderOf(['a.txt'])).toBeNull()
    expect(sketchFolderOf(['__MACOSX/s/._a.pde'])).toBeNull()
  })
})

describe('zip から、コードと画像を集める', () => {
  it('直下の .pde の全部を、名前の順につなぐ。別のフォルダの .pde は読まない', async () => {
    const sketch = await zip({ 'ball/ball.pde': 'A();', 'ball/Ball2.pde': 'B();', 'ball/sub/c.pde': 'C();', 'other/deeper/o.pde': 'O();' })
    const html = await processingToVersionFile(file('ball.zip', sketch), { check: ok })
    // 名前の順（大文字が先）
    expect((await dataOf(html)).code).toBe('B();\nA();')
  })
  it('data フォルダ（その下も）の PNG、JPEG、GIF を、data フォルダからの場所で入れる。ほかは入れない', async () => {
    const sketch = await zip({ 'ball/ball.pde': 'x', 'ball/data/cat.png': 'PNGDATA', 'ball/data/sub/dog.JPG': 'JPG', 'ball/data/a.gif': 'GIF', 'ball/data/a.txt': 'text', 'ball/other/b.png': 'no', 'ball/Data/c.png': 'no' })
    const html = await processingToVersionFile(file('ball.zip', sketch), { check: ok })
    const images = (await dataOf(html)).images
    expect(Object.keys(images).sort()).toEqual(['a.gif', 'cat.png', 'sub/dog.JPG'])
    expect(images['cat.png']).toBe(`data:image/png;base64,${btoa('PNGDATA')}`)
    expect(images['sub/dog.JPG'].startsWith('data:image/jpeg;base64,')).toBe(true)
  })
  it('名前は、選んだファイルの名前のまま。HTML として送れる', async () => {
    const html = await processingToVersionFile(file('作品.pde', 'size(200, 200);'), { check: ok })
    expect(html.name).toBe('作品.pde')
    expect(fileTypeOf(html)).toBe('text/html')
  })
  it('.pde が無い zip は、「Processing のファイル（.pde）が、見つかりません」', async () => {
    expect(await message(processingToVersionFile(file('a.zip', await zip({ 'a.txt': 'x' })), { check: ok }))).toBe('Processing のファイル（.pde）が、見つかりません')
  })
  it('zip として読めない時は、動かせませんでした', async () => {
    expect(await message(processingToVersionFile(file('a.zip', 'not a zip'), { check: ok }))).toBe('この Processing は、動かせませんでした（a.zip を zip として読めません）')
  })
  it('大きすぎる時は、「ファイルが大きすぎます」', async () => {
    expect(await message(processingToVersionFile(file('a.pde', new Uint8Array(MAX_FILE_BYTES + 1)), { check: ok }))).toBe('ファイルが大きすぎます')
  })
})

describe('フォルダの中身から作る（GitHub から取り込む時の入口）', () => {
  const bytes = (text: string) => new TextEncoder().encode(text)
  it('直下の .pde と、data の画像だけを使う', async () => {
    const html = await processingFilesToVersionFile(
      'ball',
      [
        { path: 'b.pde', bytes: bytes('B();') },
        { path: 'a.pde', bytes: bytes('A();') },
        { path: 'sub/c.pde', bytes: bytes('C();') },
        { path: 'data/x.png', bytes: bytes('PNG') },
        { path: 'readme.png', bytes: bytes('no') },
      ],
      { check: ok },
    )
    const data = await dataOf(html)
    expect(data.code).toBe('A();\nB();')
    expect(Object.keys(data.images)).toEqual(['x.png'])
    expect(html.name).toBe('ball')
  })
  it('直下に .pde が無い時は、見つかりません', async () => {
    expect(await message(processingFilesToVersionFile('x', [{ path: 'sub/c.pde', bytes: bytes('C();') }], { check: ok }))).toBe('Processing のファイル（.pde）が、見つかりません')
  })
})

describe('zip を Processing として読むか', () => {
  it('.kt が無く、.pde がある zip だけ', async () => {
    expect(await zipIsProcessing(file('a.zip', await zip({ 's/s.pde': 'x' })))).toBe(true)
    expect(await zipIsProcessing(file('a.zip', await zip({ 's/s.pde': 'x', 'k/A.kt': 'fun App() {}' })))).toBe(false)
    expect(await zipIsProcessing(file('a.zip', await zip({ 'readme.txt': 'x' })))).toBe(false)
    expect(await zipIsProcessing(file('a.zip', 'not a zip'))).toBe(false)
  })
  it('.pde の名前の見分け', () => {
    expect(isProcessingFileName('A.PDE')).toBe(true)
    expect(isProcessingFileName('a.zip')).toBe(false)
  })
})

describe('動かせない書き方を、動かす前に断る', () => {
  it.each([
    ['size(400, 400, P3D);', 'P3D'],
    ['size(400, 400, OPENGL);', 'OPENGL'],
    ['import processing.sound.*;\nvoid setup() {}', 'import'],
    ['void settings() { size(10, 10); }', 'settings()'],
    ['void settings () {}', 'settings()'],
  ])('%s', async (code, word) => {
    expect(await message(processingToVersionFile(file('a.pde', code), { check: ok }))).toBe(`この Processing は、動かせませんでした（${word} は、動かせません）`)
  })
  it('注釈と文字列の中にある時は、断らない', () => {
    expect(findUnsupported('// P3D の話\n/* import settings() */\nString s = "OPENGL import";\nchar c = \'"\'; ellipse(1, 1, 2, 2);')).toBeNull()
    expect(findUnsupported('/* 注釈 */ size(10, 10, P3D);')).toBe('P3D')
  })
  it('大文字と小文字、ほかの語の一部は、見分ける', () => {
    expect(findUnsupported('int P3Dx = 1; int important = 2; int myimport = 3; boolean settings = true;')).toBeNull()
  })
  it('注釈と文字列の中を、空白にする（長さと改行は変えない）', () => {
    const code = 'a("x\\"y"); // c\nb /* d\ne */ c'
    const stripped = stripCommentsAndStrings(code)
    expect(stripped.length).toBe(code.length)
    expect(stripped.split('\n').length).toBe(code.split('\n').length)
    expect(stripped).not.toContain('x')
    expect(stripped).toContain('a(')
    expect(stripped).toContain('c')
  })
})

describe('最初の絵の確かめ', () => {
  it('最初の絵の前のエラーは、「この Processing は、動かせませんでした（エラーの中身）」', async () => {
    const check = async () => ({ ok: false, detail: 'x is not defined' }) as const
    expect(await message(processingToVersionFile(file('a.pde', 'void setup(){}'), { check }))).toBe('この Processing は、動かせませんでした（x is not defined）')
  })
  it('確かめには、まとめた HTML を渡す', async () => {
    let seen = ''
    await processingToVersionFile(file('a.pde', 'size(10, 10);'), {
      check: async (html) => {
        seen = await html.text()
        return { ok: true }
      },
    })
    expect(seen).toContain('id="pcanvas"')
  })
  it('枠からの知らせを読む。決めた形でない物は読まない', () => {
    expect(readStartReport({ kind: PROCESSING_MESSAGE, ok: true })).toEqual({ ok: true })
    expect(readStartReport({ kind: PROCESSING_MESSAGE, ok: false, detail: 'x'.repeat(400) })).toEqual({ ok: false, detail: 'x'.repeat(300) })
    expect(readStartReport({ kind: 'pre-11:kotlin', ok: true })).toBeNull()
    expect(readStartReport({ kind: PROCESSING_MESSAGE })).toBeNull()
    expect(readStartReport(null)).toBeNull()
  })
})

describe('まとめた HTML', () => {
  const html = buildProcessingHtml({ code: 'size(200, 100);\nvoid draw() {}', images: { 'a.png': 'data:image/png;base64,AAAA' } }, 'ball <1>.pde')
  it('Processing.js の著作権の表示と、MIT の許しの文が入っている', () => {
    expect(html).toContain('Copyright (C) 2008 John Resig')
    expect(html).toContain('Permission is hereby granted, free of charge')
    expect(html).toContain('THE SOFTWARE IS PROVIDED "AS IS"')
  })
  it('自分からは通信しない（外の URL を読む所が無い）', () => {
    // Processing.js の本体と、注釈を除いた、こちらの書いた所
    const mine = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script>[^]*?<\/script>/, '')
    expect(mine).not.toMatch(/https?:\/\//)
    expect(mine).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/)
    expect(mine).not.toMatch(/<(link|iframe|embed|object)\b|\bsrc="(?!data:)/)
  })
  it('canvas の大きさは、コードの size() のまま。題は、逃がして入れる', () => {
    expect(html).toContain('<canvas id="pcanvas" width="200" height="100">')
    expect(html).toContain('<title>ball &#60;1&#62;.pde</title>')
    expect(sketchSize('size(w, h);')).toBeNull()
    expect(sketchSize('size(400, 300, P2D);')).toEqual({ width: 400, height: 300 })
  })
  it('コードの中に </script> があっても、切れない', () => {
    const tricky = buildProcessingHtml({ code: 'String s = "</script><!-- x";', images: {} }, 'a')
    expect(tricky.match(/<\/script>/g)?.length).toBe(3)
    expect(tricky).not.toContain('"</script><!--')
  })
  it('枠の約束で、Kotlin や、移った先の画面と見分けられる印の文字を、持たない', () => {
    expect(html).not.toContain('pre-11:kotlin')
    expect(html).not.toContain('pre-11:screen:')
  })
})
