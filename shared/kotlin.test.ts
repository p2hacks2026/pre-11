import { describe, expect, it } from 'vitest'
import { isGithubSource, sourceName } from './github.ts'
import { kotlinChoices, kotlinRole } from './kotlin.ts'

// 決まり「ファイルを選ぶ」の、Kotlin のプロジェクトのフォルダの見分け方（仕様書「まだ決めていないこと」の仮の答え）。

describe('Kotlin のプロジェクトのフォルダ', () => {
  it('直下に gradle のファイルがあり、中に .kt があるフォルダ。入れ子は、いちばん上だけ。中の .kt は、1つずつは出さない', () => {
    expect(
      kotlinChoices([
        'README.md',
        'samples/Hello.kt',
        'android/settings.gradle.kts',
        'android/app/build.gradle.kts',
        'android/app/src/main/java/com/ex/MainActivity.kt',
        'other/build.gradle',
        'other/src/A.kt',
      ]),
    ).toEqual({ folders: ['android/', 'other/'], files: ['samples/Hello.kt'] })
  })

  it('リポジトリのいちばん上がプロジェクトの時は /', () => {
    expect(kotlinChoices(['settings.gradle', 'app/build.gradle', 'app/src/main/A.kt', 'tools/B.kt'])).toEqual({ folders: ['/'], files: [] })
  })

  it('gradle のファイルがあっても、.kt が無いフォルダは出さない。.kts は .kt ではない', () => {
    expect(kotlinChoices(['java-app/build.gradle.kts', 'java-app/Main.java'])).toEqual({ folders: [], files: [] })
  })

  it('build、test、androidTest のフォルダは、見ない。java/ より下の build は、パッケージの名前', () => {
    expect(kotlinChoices(['a/build.gradle', 'a/build/G.kt', 'a/src/test/T.kt', 'a/src/androidTest/U.kt', 'test/x/build.gradle', 'test/x/A.kt'])).toEqual({
      folders: [],
      files: [],
    })
    expect(kotlinChoices(['b/build.gradle', 'b/src/main/java/com/ex/build/B.kt'])).toEqual({ folders: ['b/'], files: [] })
  })

  it('読み込みで読む .kt が無いフォルダは、プロジェクトに出さない（kotlin/ の下に置いた時）', () => {
    expect(kotlinChoices(['kotlin/sample/build.gradle', 'kotlin/sample/build/Gen.kt']).folders).toEqual([])
    expect(kotlinChoices(['kotlin/sample/build.gradle', 'kotlin/sample/A.kt']).folders).toEqual(['kotlin/sample/'])
  })

  it('まとめる時に読むのは、.kt、画像、strings.xml、assets の文字のファイル', () => {
    expect(
      ['src/A.kt', 'res/drawable/c.PNG', 'res/values-en/strings.xml', 'src/main/assets/d.json', 'res/layout/e.xml', 'build/F.kt', 'build.gradle.kts', 'a/._A.kt'].map(kotlinRole),
    ).toEqual(['source', 'image', 'strings', 'text', null, null, null, null])
  })
})

describe('Kotlin の出どころ', () => {
  it('版の名前は、フォルダの名前（いちばん上の時は、リポジトリの名前）か、ファイルの名前', () => {
    expect(sourceName({ repo: 'me/cats', path: '/' })).toBe('cats')
    expect(sourceName({ repo: 'me/cats', path: 'apps/android/' })).toBe('android')
    expect(sourceName({ repo: 'me/cats', path: 'src/Main.kt' })).toBe('Main.kt')
  })

  it('出どころの場所は、フォルダ（終わりに /）か .kt も通す。外を指す物は通さない', () => {
    const source = (path: string) => ({ repo: 'me/app', branch: 'main', path })
    for (const path of ['/', 'android/', 'a/b/', 'a/Main.kt']) expect(isGithubSource(source(path)), path).toBe(true)
    for (const path of ['', '//', '../', 'a/../', '/a/', 'a//', 'a/.//', '../A.kt', 'a/b']) expect(isGithubSource(source(path)), path).toBe(false)
  })
})
