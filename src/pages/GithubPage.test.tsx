import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchGithubSession } from '../api/github.ts'
import App from '../App.tsx'
import { GithubView } from './GithubPage.tsx'
import type { GithubLogin } from './use-github-login.ts'

const render = (login: GithubLogin) =>
  renderToString(
    <StaticRouter location="/github">
      <GithubView login={login} />
    </StaticRouter>,
  )
const count = (html: string, part: string) => html.split(`data-part="${part}"`).length - 1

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

  it('ログインしていない時は、「GitHub でログイン」ボタンが出て、押すと GitHub へ移る所へ行く（AT-1）', () => {
    const html = render('out')
    expect(count(html, 'login')).toBe(1)
    expect(html).toMatch(/<a[^>]*href="\/api\/github\/login"[^>]*data-part="login"[^>]*>GitHub でログイン<\/a>/)
  })

  it('ログインしていない時は、リポジトリ、ブランチ、ファイルの一覧は出ない（AT-3）', () => {
    for (const login of ['out', 'unavailable', 'loading'] as const) {
      const html = render(login)
      for (const part of ['repos', 'repo', 'branch', 'files', 'file']) {
        expect(count(html, part), `${login} ${part}`).toBe(0)
      }
    }
  })

  it('ログインしている時は、「GitHub でログイン」ボタンは出ず、一覧の置き場所が出る', () => {
    const html = render('in')
    expect(count(html, 'login')).toBe(0)
    for (const part of ['repos', 'branch', 'files']) expect(count(html, part), part).toBe(1)
    expect(count(html, 'repo')).toBeGreaterThanOrEqual(1)
    expect(count(html, 'file')).toBeGreaterThanOrEqual(1)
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
      const html = render(login)
      for (const part of ['private-note', 'import', 'close']) expect(count(html, part), `${login} ${part}`).toBe(1)
      expect(html).toMatch(/<a[^>]*href="\/new"[^>]*>閉じる<\/a>/)
      expect(html).not.toMatch(/<a\b[^>]*data-part="close"[^>]*disabled/)
    }
  })

  it('リポジトリに書き込む操作（コミット、PR を作る）のボタンは、出ない', () => {
    expect(controls(render('out'))).toEqual(['GitHub でログイン', '取り込む', '閉じる'].sort())
    expect(controls(render('in'))).toEqual(['取り込む', '閉じる'].sort())
  })

  it('動きがまだ無い見本は、押せない', () => {
    const html = render('in')
    for (const part of ['repos', 'branch', 'files', 'import']) {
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
