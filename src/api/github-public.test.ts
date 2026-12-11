import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicBranches, publicHead, publicRaw, publicTree } from './github-public.ts'

const COMMIT = 'a'.repeat(40)
const TREE = 'b'.repeat(40)

/** GitHub の代わり。URL の中の字（正規表現の時は、合うか）で、返す物を決める。どれにも合わない時は 404 */
function stubGithub(answers: [string | RegExp, () => Response][]) {
  const calls: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return answers.find(([part]) => (typeof part === 'string' ? url.includes(part) : part.test(url)))?.[1]() ?? new Response('{}', { status: 404 })
  })
  return calls
}

const repoInfo: [RegExp, () => Response] = [/\/repos\/o\/n$/, () => Response.json({ default_branch: 'main', private: false })]

afterEach(() => vi.unstubAllGlobals())

describe('公開のリポジトリを端末から読む', () => {
  it('ブランチを読む。GitHub には、Referer もクッキーも送らない', async () => {
    const calls = stubGithub([['/repos/o/n/branches', () => Response.json([{ name: 'main' }, { name: 'a/b' }])], repoInfo])
    await expect(publicBranches('o/n')).resolves.toEqual({ defaultBranch: 'main', branches: ['main', 'a/b'] })
    for (const { url, init } of calls) {
      expect(url.startsWith('https://api.github.com/repos/o/n')).toBe(true)
      expect(init).toMatchObject({ referrerPolicy: 'no-referrer', credentials: 'omit' })
      expect(init.headers).toBeUndefined()
    }
  })

  it('無いリポジトリ（非公開も、ログインしないと同じ）は closed', async () => {
    stubGithub([])
    await expect(publicBranches('o/n')).rejects.toMatchObject({ reason: 'closed' })
    await expect(publicHead('o/n', 'main')).rejects.toMatchObject({ reason: 'closed' })
  })

  it('リポジトリはあってブランチが無い時は not_found', async () => {
    stubGithub([repoInfo])
    await expect(publicHead('o/n', 'gone')).rejects.toMatchObject({ reason: 'not_found' })
  })

  it('回数を超えた時は rate_limited', async () => {
    stubGithub([['api.github.com', () => new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0' } })]])
    await expect(publicBranches('o/n')).rejects.toMatchObject({ reason: 'rate_limited' })
  })

  it('今のコミットの中身を読む', async () => {
    const calls = stubGithub([
      ['/commits?sha=a%2Fb', () => Response.json([{ sha: COMMIT, commit: { tree: { sha: TREE } } }])],
      [`/git/trees/${TREE}`, () => Response.json({ tree: [{ path: 'a.html', type: 'blob', mode: '100644', sha: TREE, size: 3 }], truncated: false })],
      ['raw.githubusercontent.com', () => new Response('abc')],
    ])
    const tree = await publicTree('o/n', await publicHead('o/n', 'a/b'))
    expect(tree.entries.map((entry) => entry.path)).toEqual(['a.html'])
    const blob = await publicRaw('o/n', tree.commit, '画面/a.html', 10)
    await expect(blob.text()).resolves.toBe('abc')
    expect(calls.at(-1)?.url).toBe(`https://raw.githubusercontent.com/o/n/${COMMIT}/%E7%94%BB%E9%9D%A2/a.html`)
  })

  it('上限より大きいファイルは too_large', async () => {
    stubGithub([['raw.githubusercontent.com', () => new Response('abcd')]])
    await expect(publicRaw('o/n', COMMIT, 'a.html', 3)).rejects.toMatchObject({ reason: 'too_large' })
  })

  it('.. を含む場所は、読みに行かない', async () => {
    const calls = stubGithub([])
    await expect(publicRaw('o/n', COMMIT, '../../x/y/a.html', 10)).rejects.toMatchObject({ reason: 'not_found' })
    expect(calls).toEqual([])
  })

  it('非公開と返ってきた時は closed、空のリポジトリは not_found', async () => {
    stubGithub([[/\/repos\/o\/n$/, () => Response.json({ default_branch: 'main', private: true })]])
    await expect(publicBranches('o/n')).rejects.toMatchObject({ reason: 'closed' })
    stubGithub([['/commits', () => new Response('{}', { status: 409 })], repoInfo])
    await expect(publicHead('o/n', 'main')).rejects.toMatchObject({ reason: 'not_found' })
  })

  it('ブランチが 100 を超える時は、次の分も読む', async () => {
    const first = Array.from({ length: 100 }, (_, index) => ({ name: `b${index}` }))
    stubGithub([[/&page=1$/, () => Response.json(first)], [/&page=2$/, () => Response.json([{ name: 'last' }])], repoInfo])
    await expect(publicBranches('o/n')).resolves.toMatchObject({ branches: expect.arrayContaining(['b0', 'b99', 'last']) })
  })
})
