import { describe, expect, it } from 'vitest'
import type { Version } from '../api/places.ts'
import { latestGithubRepo, matchingNames, shownNames } from './github-choice.ts'

const version = (number: number, repo?: string): Version => ({
  number,
  kind: 'image',
  fileName: 'a.png',
  fileUrl: '',
  createdAt: '',
  createdBy: '',
  ...(repo ? { github: { repo, branch: 'main', path: 'a.png' } } : {}),
})

describe('「＋」で覚えるリポジトリ（Issue #161）', () => {
  it('いちばん新しい GitHub の版のリポジトリ。その後に端末の版があってもよい（AT-4）', () => {
    expect(latestGithubRepo([version(1, 'me/old'), version(2, 'me/new'), version(3)])).toBe('me/new')
  })

  it('GitHub の版が無い場は、何も無い（AT-5）', () => {
    expect(latestGithubRepo([version(1), version(2)])).toBeNull()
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
