import { describe, expect, it } from 'vitest'
import { listedChoices } from './github-tree.ts'
import { isGithubSource, isKotlinSource } from './github.ts'
import { webAppFolders } from './web-app.ts'

// 決まり「Web のアプリの組み立て」の見分け方と、一覧の作り方。

const blob = (path: string, mode = '100644') => ({ path, type: 'blob', mode, sha: 'a'.repeat(40), size: 1 })
const list = (paths: string[]) => listedChoices(paths.map((path) => blob(path)))

describe('Web のアプリのフォルダ', () => {
  it('同じフォルダに package.json と index.html がある物。いちばん上は /', () => {
    expect(webAppFolders(['package.json', 'index.html', 'apps/web/package.json', 'apps/web/index.html'])).toEqual(['/', 'apps/web/'])
  })

  it('片方だけの物と、node_modules の中は、入らない', () => {
    expect(webAppFolders(['a/package.json', 'b/index.html', 'node_modules/x/package.json', 'node_modules/x/index.html', 'c/node_modules/y/package.json', 'c/node_modules/y/index.html'])).toEqual([])
  })
})

describe('一覧', () => {
  it('Web のアプリのフォルダは / 付きで出て、その index.html は出ない。ほかのファイルは、今まで通り（AT-1）', () => {
    expect(list(['web/package.json', 'web/index.html', 'web/about.html', 'web/public/logo.png', 'docs/index.html'])).toEqual({
      files: ['docs/index.html', 'web/', 'web/about.html', 'web/public/logo.png'],
      webApps: ['web/'],
      processing: [],
    })
  })

  it('入れ子の Web のアプリは、それぞれ出る', () => {
    expect(list(['package.json', 'index.html', 'demo/package.json', 'demo/index.html']).webApps).toEqual(['/', 'demo/'])
  })

  it('同じフォルダが Kotlin のプロジェクトの時は、Kotlin（index.html は、ファイルとして出る）', () => {
    expect(list(['build.gradle', 'app/src/main/java/Main.kt', 'package.json', 'index.html'])).toEqual({ files: ['/', 'index.html'], webApps: [], processing: [] })
  })

  it('ほかを指すだけの物（リンク）では、Web のアプリにしない', () => {
    expect(listedChoices([blob('web/package.json', '120000'), blob('web/index.html')])).toEqual({ files: ['web/index.html'], webApps: [], processing: [] })
  })
})

describe('出どころ', () => {
  const source = { repo: 'me/app', branch: 'main', path: 'web/', webApp: true }

  it('Web のアプリは、フォルダの場所だけ。Kotlin とは扱わない', () => {
    expect(isGithubSource(source)).toBe(true)
    expect(isGithubSource({ ...source, path: 'web/index.html' })).toBe(false)
    expect(isGithubSource({ ...source, webApp: 'yes' })).toBe(false)
    expect(isKotlinSource(source)).toBe(false)
    expect(isKotlinSource({ path: 'android/' })).toBe(true)
  })
})
