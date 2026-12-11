import { describe, expect, it } from 'vitest'
import type { Version } from '../api/places.ts'
import { fromBranchOf, latestGithubSource, matchingNames, shownNames } from './github-choice.ts'

const version = (number: number, repo?: string, branch = 'main'): Version => ({
  number,
  kind: 'image',
  fileName: 'a.png',
  fileUrl: '',
  createdAt: '',
  createdBy: '',
  ...(repo ? { github: { repo, branch, path: 'a.png' } } : {}),
})

describe('「＋」で覚えるリポジトリとブランチ（決まり「ファイルを選ぶ」）', () => {
  it('いちばん新しい GitHub の版のリポジトリとブランチ。その後に端末の版があってもよい', () => {
    expect(latestGithubSource([version(1, 'me/old'), version(2, 'me/new', 'screens'), version(3)])).toMatchObject({ repo: 'me/new', branch: 'screens' })
  })

  it('GitHub の版が無い場は、何も無い', () => {
    expect(latestGithubSource([version(1), version(2)])).toBeNull()
  })
})

describe('「＋」から来た時に、初めから選ぶブランチ', () => {
  const from = { repo: 'Me/App', branch: 'screens', path: 'a.html' }

  it('元の場のリポジトリを選んでいて、そのブランチがある時', () => {
    expect(fromBranchOf(from, 'me/app', ['main', 'screens'])).toBe('screens')
  })

  it('ほかのリポジトリ、ブランチがもう無い時、読む前、「＋」でない時は、無し（既定のブランチ）', () => {
    expect(fromBranchOf(from, 'me/other', ['main', 'screens'])).toBeNull()
    expect(fromBranchOf(from, 'me/app', ['main'])).toBeNull()
    expect(fromBranchOf(from, null, [])).toBeNull()
    expect(fromBranchOf(null, 'me/app', ['screens'])).toBeNull()
  })
})

describe('名前の絞り込み', () => {
  it('大文字と小文字、前後の空白は気にしない。何も打っていない時は全部', () => {
    expect(matchingNames(['Fix-A', 'main'], ' fix ')).toEqual(['Fix-A'])
    expect(matchingNames(['Fix-A', 'main'], '  ')).toEqual(['Fix-A', 'main'])
  })

  it('残す物は、合わなくても、元の並びで残る', () => {
    expect(shownNames(['a', 'main', 'x-1'], 'x', ['main', null])).toEqual(['main', 'x-1'])
  })
})
