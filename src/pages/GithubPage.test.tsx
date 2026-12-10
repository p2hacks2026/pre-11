import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchGithubRepos, fetchGithubSession } from '../api/github.ts'
import App from '../App.tsx'
import { GithubView, NO_REPOS, PRIVATE_NOTE } from './GithubPage.tsx'
import type { GithubLogin } from './use-github-login.ts'
import type { GithubRepos } from './use-github-repos.ts'

const sampleList: GithubRepos = {
  status: 'ready',
  repos: [
    { id: 1, fullName: 'me/public-app', private: false },
    { id: 2, fullName: 'me/secret-app', private: true },
  ],
  installUrl: 'https://github.com/apps/test-app/installations/new',
}

const render = (login: GithubLogin, repos: GithubRepos = { status: 'idle' }, selectedRepoId: number | null = null) =>
  renderToString(
    <StaticRouter location="/github">
      <GithubView login={login} repos={repos} selectedRepoId={selectedRepoId} onSelectRepo={() => {}} />
    </StaticRouter>,
  )
const count = (html: string, part: string) => html.split(`data-part="${part}"`).length - 1
/** 確かめの文の置き場所の中身 */
const note = (html: string) => html.match(/<p[^>]*data-part="private-note"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? null

/** 押せる物（button と a）の名前。中の部品の有る無しに関わらず読む */
const controls = (html: string) =>
  [...html.matchAll(/<(button|a)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((match) => match[2].replace(/<[^>]*>/g, '').trim()).sort()

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('画面「GitHub から選ぶ」', () => {
  it('/github で、この画面が出る', () => {
    const html = renderToString(
      <StaticRouter location="/github">
        <App />
      </StaticRouter>,
    )
    expect(html).toContain('data-screen="github"')
  })

  it('ログインしていない時は、「GitHub でログイン」ボタンが出て、押すと GitHub へ移る所へ行く', () => {
    const html = render('out')
    expect(count(html, 'login')).toBe(1)
    expect(html).toMatch(/<a[^>]*href="\/api\/github\/login"[^>]*data-part="login"[^>]*>GitHub でログイン<\/a>/)
  })

  it('ログインしていない時は、リポジトリ、ブランチ、ファイルの一覧は出ない', () => {
    for (const login of ['out', 'unavailable', 'loading'] as const) {
      const html = render(login)
      for (const part of ['repos', 'repo', 'branch', 'files', 'file']) {
        expect(count(html, part), `${login} ${part}`).toBe(0)
      }
    }
  })

  it('ログインしている時は、「GitHub でログイン」ボタンは出ず、この道具を入れたリポジトリが一覧に出る（AT-1）', () => {
    const html = render('in', sampleList)
    expect(count(html, 'login')).toBe(0)
    expect(count(html, 'repo')).toBe(2)
    expect(html).toContain('me/public-app')
    expect(html).toContain('me/secret-app')
    // リポジトリは選べる。ブランチとファイルは、まだ見本（押せない）
    expect(html).not.toMatch(/<fieldset[^>]*data-part="repos"[^>]*disabled/)
    expect(html).not.toMatch(/<input[^>]*name="repo"[^>]*disabled/)
    for (const part of ['branch', 'files']) expect(count(html, part), part).toBe(1)
  })

  it('入れたリポジトリが1つも無い時は、「この道具を、リポジトリに入れてください」と、入れるための画面へのリンクが出る（AT-2）', () => {
    const html = render('in', { status: 'ready', repos: [], installUrl: 'https://github.com/apps/test-app/installations/new' })
    expect(count(html, 'repo')).toBe(0)
    expect(html).toContain(NO_REPOS)
    expect(html).toMatch(/<a[^>]*href="https:\/\/github.com\/apps\/test-app\/installations\/new"[^>]*data-part="install"/)
  })

  it('入れるための画面が分からない時（道具の名前が設定されていない時）は、文だけが出る', () => {
    const html = render('in', { status: 'ready', repos: [], installUrl: null })
    expect(html).toContain(NO_REPOS)
    expect(count(html, 'install')).toBe(0)
  })

  it('非公開のリポジトリを選ぶと、確かめの文が出て、公開のリポジトリを選び直すと、出なくなる（AT-3）', () => {
    expect(note(render('in', sampleList, null))).toBe('')
    expect(note(render('in', sampleList, 2))).toBe(PRIVATE_NOTE)
    expect(note(render('in', sampleList, 1))).toBe('')
    // 選んだリポジトリに、印が付いている
    expect(render('in', sampleList, 2)).toMatch(/<input[^>]*checked=""[^>]*value="2"/)
  })

  it('一覧を読んでいる間と、読めなかった時', () => {
    expect(count(render('in', { status: 'loading' }), 'repo')).toBe(0)
    expect(count(render('in', { status: 'loading' }), 'no-repos')).toBe(0)
    expect(render('in', { status: 'failed' })).toContain('リポジトリの一覧を読めませんでした')
  })

  it('道具の鍵がまだ設定されていない時は、「GitHub でログイン」を押せない形で出し、わけを添える', () => {
    const html = render('unavailable')
    expect(html).toMatch(/<button[^>]*data-part="login"[^>]*disabled=""[^>]*>GitHub でログイン<\/button>/)
    expect(html).toContain('道具の鍵が設定されていません')
  })

  it('ログインしているかを読んでいる間は、「GitHub でログイン」ボタンを出さない（ログインした人に、一瞬出ないように）', () => {
    expect(count(render('loading'), 'login')).toBe(0)
  })

  it('どの時も、確かめの文の置き場所と、「取り込む」「閉じる」が出る。「閉じる」を押すと、新しく始めるへ移る', () => {
    for (const login of ['out', 'in', 'unavailable', 'loading'] as const) {
      const html = render(login, sampleList)
      for (const part of ['private-note', 'import', 'close']) expect(count(html, part), `${login} ${part}`).toBe(1)
      expect(html).toMatch(/<a[^>]*href="\/new"[^>]*>閉じる<\/a>/)
    }
  })

  it('リポジトリに書き込む操作（コミット、PR を作る）のボタンは、出ない', () => {
    expect(controls(render('out'))).toEqual(['GitHub でログイン', '取り込む', '閉じる'].sort())
    expect(controls(render('in', sampleList))).toEqual(['取り込む', '閉じる'].sort())
    expect(controls(render('in', { status: 'ready', repos: [], installUrl: 'https://github.com/apps/a/installations/new' }))).toEqual(
      ['GitHub で、この道具を入れる', '取り込む', '閉じる'].sort(),
    )
  })

  it('動きがまだ無い見本は、押せない', () => {
    const html = render('in', sampleList)
    for (const part of ['branch', 'files', 'import']) {
      expect(html, part).toMatch(new RegExp(`<[a-z]+\\b[^>]*data-part="${part}"[^>]*\\bdisabled=""`))
    }
  })
})

describe('ログインしているかを読む（fetchGithubSession）', () => {
  it('Worker の答えを、そのまま返す', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      return Response.json({ configured: true, loggedIn: true })
    })
    expect(await fetchGithubSession()).toEqual({ configured: true, loggedIn: true })
    expect(urls).toEqual(['/api/github/session'])
  })

  it('読めなかった時は、失敗にする（画面は、ログインしていない時と同じ出し方にする）', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'failed' }, { status: 500 }))
    await expect(fetchGithubSession()).rejects.toThrow()
  })
})

describe('リポジトリの一覧を読む（fetchGithubRepos）', () => {
  it('Worker の答えを返す', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ repos: sampleList.status === 'ready' ? sampleList.repos : [], installUrl: 'https://github.com/apps/a/installations/new' }))
    expect(await fetchGithubRepos()).toEqual({ repos: sampleList.status === 'ready' ? sampleList.repos : [], installUrl: 'https://github.com/apps/a/installations/new' })
  })

  it('401 の時は null（ログインしていない時と同じ出し方にする）。ほかの失敗は、失敗にする', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'not_logged_in' }, { status: 401 }))
    expect(await fetchGithubRepos()).toBeNull()
    vi.stubGlobal('fetch', async () => Response.json({ error: 'failed' }, { status: 500 }))
    await expect(fetchGithubRepos()).rejects.toThrow()
  })

  it('入れるための画面は、GitHub の物だけを使う', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ repos: [], installUrl: 'https://example.test/evil' }))
    expect(await fetchGithubRepos()).toEqual({ repos: [], installUrl: null })
  })
})
