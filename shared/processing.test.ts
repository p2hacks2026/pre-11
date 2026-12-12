import { describe, expect, it } from 'vitest'
import { folderFiles, listedChoices } from './github-tree.ts'
import { isGithubSource, isKotlinSource } from './github.ts'
import { processingFolders, processingRole } from './processing.ts'

// 決まり「Processing の取り込み」「ファイルを選ぶ」の、GitHub のスケッチのフォルダの見分け方と、一覧の形。

const blob = (path: string, mode = '100644') => ({ path, type: 'blob', mode, sha: 'a'.repeat(40), size: 1 })
const tree = (path: string) => ({ path, type: 'tree', mode: '040000', sha: 'b'.repeat(40), size: 0 })
const list = (paths: string[]) => listedChoices(paths.map((path) => blob(path)))

describe('Processing のスケッチのフォルダ', () => {
  it('直下に .pde があるフォルダ。リポジトリのいちばん上は /', () => {
    expect(processingFolders(['sketch/sketch.pde', 'sketch/Ball.pde', 'other/readme.md', 'top.pde'], [], [])).toEqual(['sketch/', '/'])
  })

  it('.pde が下の下にだけある物は、その下のフォルダが、スケッチのフォルダ（上のフォルダは、直下に無いので出ない）', () => {
    expect(processingFolders(['a/b/c.pde'], [], [])).toEqual(['a/b/'])
  })

  it('Kotlin のプロジェクトのフォルダと、その中のフォルダと、Web のアプリのフォルダは、除く', () => {
    expect(processingFolders(['app/a.pde', 'app/sub/b.pde', 'ok/c.pde', 'web/d.pde'], ['app/'], ['web/'])).toEqual(['ok/'])
    expect(processingFolders(['a.pde', 'x/b.pde'], ['/'], [])).toEqual([])
  })

  it('node_modules の中は、除く', () => {
    expect(processingFolders(['node_modules/x/a.pde', 'ok/b.pde'], [], [])).toEqual(['ok/'])
  })

  it('大文字の .PDE も、.pde', () => {
    expect(processingFolders(['s/A.PDE'], [], [])).toEqual(['s/'])
  })
})

describe('一覧', () => {
  it('スケッチのフォルダは / 付きで出て、processing にも入る。.pde は、1つずつは出ない（AT-1）', () => {
    expect(list(['sketch/sketch.pde', 'sketch/Ball.pde', 'sketch/data/cat.png', 'page.html'])).toEqual({
      files: ['page.html', 'sketch/', 'sketch/data/cat.png'],
      webApps: [],
      processing: ['sketch/'],
    })
  })

  it('リポジトリのいちばん上が、スケッチのフォルダの時は /', () => {
    expect(list(['a.pde']).processing).toEqual(['/'])
    expect(list(['a.pde']).files).toEqual(['/'])
  })

  it('Kotlin のプロジェクトの中の .pde と、Web のアプリのフォルダの .pde は、スケッチのフォルダとして出ない', () => {
    expect(list(['build.gradle', 'src/Main.kt', 'src/x.pde', 'web/package.json', 'web/index.html', 'web/y.pde'])).toEqual({
      files: ['/', 'web/'],
      webApps: ['web/'],
      processing: [],
    })
  })

  it('リンクだけの .pde は、数えない', () => {
    expect(listedChoices([blob('s/a.pde', '120000')]).processing).toEqual([])
  })
})

describe('出どころの形', () => {
  it('processing の印は、フォルダの時だけ通る。Kotlin としては扱わない', () => {
    const source = { repo: 'me/cats', branch: 'main', path: 'sketch/', processing: true }
    expect(isGithubSource(source)).toBe(true)
    expect(isKotlinSource(source)).toBe(false)
    expect(isGithubSource({ ...source, path: 'sketch/a.pde' })).toBe(false)
    expect(isGithubSource({ ...source, webApp: true })).toBe(false)
    expect(isKotlinSource({ path: 'sketch/' })).toBe(true)
  })
})

describe('スケッチのフォルダから読む物', () => {
  it('直下の .pde と、data の下の PNG、JPEG、GIF だけ', () => {
    expect(processingRole('a.pde')).toBe('source')
    expect(processingRole('Ball.PDE')).toBe('source')
    expect(processingRole('data/cat.png')).toBe('image')
    expect(processingRole('data/img/dog.JPG')).toBe('image')
    expect(processingRole('data/x.jpeg')).toBe('image')
    expect(processingRole('data/x.gif')).toBe('image')
    expect(processingRole('sub/a.pde')).toBeNull()
    expect(processingRole('cat.png')).toBeNull()
    expect(processingRole('data/font.ttf')).toBeNull()
    expect(processingRole('data/readme.txt')).toBeNull()
  })

  it('folderFiles は、種類が processing の時、その物だけを、フォルダからの場所で返す', () => {
    const entries = [tree('s'), blob('s/a.pde'), blob('s/b.pde'), blob('s/data/c.png'), blob('s/sub/d.pde'), blob('s/notes.txt'), blob('other/e.pde')]
    expect(folderFiles(entries, 's/', 'processing')).toEqual([
      { path: 'a.pde', sha: 'a'.repeat(40), size: 1 },
      { path: 'b.pde', sha: 'a'.repeat(40), size: 1 },
      { path: 'data/c.png', sha: 'a'.repeat(40), size: 1 },
    ])
    expect(folderFiles(entries, 'none/', 'processing')).toBe('not_found')
  })

  it('いちばん上のフォルダは、/ で読む。Kotlin の読み方では、.pde は読まない', () => {
    const entries = [blob('a.pde'), blob('data/c.gif')]
    expect(folderFiles(entries, '/', 'processing')).toEqual([
      { path: 'a.pde', sha: 'a'.repeat(40), size: 1 },
      { path: 'data/c.gif', sha: 'a'.repeat(40), size: 1 },
    ])
    expect(folderFiles(entries, '/')).toEqual([{ path: 'data/c.gif', sha: 'a'.repeat(40), size: 1 }])
  })
})
