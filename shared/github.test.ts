import { describe, expect, it } from 'vitest'
import { encodePath, fileNameOfPath, fileTypeOfPath, isBranchName, isFilePath, isRepoName } from './github.ts'

describe('GitHub から取り込む物の形（外から来た値を、URL に入れる前に確かめる）', () => {
  it('リポジトリの名前', () => {
    for (const ok of ['me/app', 'My-Org/app.site', 'a/b_c-d.e', 'x/.github']) expect(isRepoName(ok), ok).toBe(true)
    for (const ng of ['', 'me', 'me/', '/app', 'me/app/x', 'me/..', 'me/.', '../app', '-me/app', 'me/a b', 'me/a%2F', 'me/a?b', 'me/a#b']) {
      expect(isRepoName(ng), ng).toBe(false)
    }
  })

  it('ブランチの名前', () => {
    for (const ok of ['main', 'feature/top', 'v1.2', 'ユーザー/直し']) expect(isBranchName(ok), ok).toBe(true)
    for (const ng of ['', 'a..b', '/a', 'a/', 'a//b', 'a b', 'a~1', 'a^', 'a:b', 'a?', 'a*', 'a[', 'a\\b', 'a@{1}', '-a', 'a.', 'a\n']) {
      expect(isBranchName(ng), JSON.stringify(ng)).toBe(false)
    }
  })

  it('ファイルの場所（取り込める種類だけ）', () => {
    for (const ok of ['index.html', 'docs/page.htm', 'img/Top.PNG', 'a/b/c.jpeg', 'x.jpg', '画面 1.html']) expect(isFilePath(ok), ok).toBe(true)
    for (const ng of ['', 'a.pdf', 'a.html/', '/a.html', 'a//b.html', '../a.html', 'a/./b.html', 'a/../b.html', 'a\u0000.html', 'html']) {
      expect(isFilePath(ng), JSON.stringify(ng)).toBe(false)
    }
  })

  it('種類と名前と、URL に入れる形', () => {
    expect(fileTypeOfPath('a/b.JPG')).toBe('image/jpeg')
    expect(fileTypeOfPath('a.svg')).toBeNull()
    expect(fileNameOfPath('a/b/画面.html')).toBe('画面.html')
    expect(encodePath('a b/画面#1.html')).toBe('a%20b/%E7%94%BB%E9%9D%A2%231.html')
  })
})
