import { describe, expect, it } from 'vitest'
import { listedPath, parseGithubUrl, splitBranch } from './github-url.ts'

describe('parseGithubUrl', () => {
  it('リポジトリの URL を読む', () => {
    for (const url of ['https://github.com/owner/name', ' https://github.com/owner/name/ ', 'github.com/owner/name', 'https://www.github.com/owner/name.git', 'https://github.com/owner/name?tab=readme-ov-file#top']) {
      expect(parseGithubUrl(url), url).toEqual({ repo: 'owner/name', rest: null })
    }
  })

  it('tree と blob の後ろを読む（% で書かれた日本語も戻す）', () => {
    expect(parseGithubUrl('https://github.com/owner/name/tree/feature/a')).toEqual({ repo: 'owner/name', rest: 'feature/a' })
    expect(parseGithubUrl('https://github.com/owner/name/blob/main/%E7%94%BB%E9%9D%A2/a.html#L3')).toEqual({ repo: 'owner/name', rest: 'main/画面/a.html' })
  })

  it('GitHub の URL の形でない物は null', () => {
    for (const url of [
      'abc',
      '',
      'https://example.com/owner/name',
      'https://github.com.example.com/owner/name',
      'https://github.com/owner',
      'https://github.com/owner/..',
      'https://github.com/owner/name/pull/3',
      'https://github.com/owner/name/tree',
      'https://github.com/owner/name/blob/main/%E0%A4%A',
    ]) {
      expect(parseGithubUrl(url), url).toBeNull()
    }
  })
})

describe('splitBranch', () => {
  it('頭から合う、いちばん長いブランチの名前を使う', () => {
    expect(splitBranch('release/v2/docs/a.html', ['release', 'release/v2', 'main'])).toEqual({ branch: 'release/v2', path: 'docs/a.html' })
    expect(splitBranch('main', ['main'])).toEqual({ branch: 'main', path: '' })
  })

  it('名前の途中までしか合わない物は、ブランチにしない', () => {
    expect(splitBranch('mainline/a.html', ['main'])).toBeNull()
  })
})

describe('listedPath', () => {
  it('一覧にあるファイルと、Kotlin のフォルダを見つける', () => {
    const files = ['a.html', 'app/']
    expect(listedPath('a.html', files)).toBe('a.html')
    expect(listedPath('app', files)).toBe('app/')
    expect(listedPath('b.html', files)).toBeNull()
    expect(listedPath('', files)).toBeNull()
  })
})
