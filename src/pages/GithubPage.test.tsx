import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchGithubRepos, fetchGithubSession } from '../api/github.ts'
import App from '../App.tsx'
import { GithubView, INSTALL_MORE, NO_BRANCH_MATCH, NO_FILES, NO_FILE_MATCH, NO_REPOS, PRIVATE_CODE_NOTE, PRIVATE_NOTE, PRIVATE_PROCESSING_NOTE } from './GithubPage.tsx'
import { choiceKind, chosenSources, refuseImport } from './github-choice.ts'
import { CANNOT_OPEN, NOT_GITHUB_URL, openFailedMessage } from './github-url-open.ts'
import type { GithubLoad } from './use-github-load.ts'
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

type Extra = {
  branches?: GithubLoad<{ defaultBranch: string | null; branches: string[] }>
  branch?: string | null
  files?: GithubLoad<string[]>
  selectedPaths?: string[]
  branchQuery?: string
  fileQuery?: string
  openedRepo?: string | null
  urlMessage?: string
  processing?: string[]
}

const render = (login: GithubLogin, repos: GithubRepos = { status: 'idle' }, selectedRepoId: number | null = null, extra: Extra = {}) =>
  renderToString(
    <StaticRouter location="/github">
      <GithubView
        login={login}
        repos={repos}
        selectedRepoId={selectedRepoId}
        onSelectRepo={() => {}}
        branches={extra.branches ?? { status: 'idle' }}
        branch={extra.branch ?? null}
        onSelectBranch={() => {}}
        files={extra.files ?? { status: 'idle' }}
        selectedPaths={extra.selectedPaths ?? []}
        onTogglePath={() => {}}
        onImport={() => {}}
        branchQuery={extra.branchQuery}
        fileQuery={extra.fileQuery}
        openedRepo={extra.openedRepo}
        urlMessage={extra.urlMessage}
        processing={extra.processing}
      />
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
    // リポジトリは選べる。ブランチとファイルを選ぶ所も出る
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
    expect(controls(render('out'))).toEqual(['GitHub でログイン', '開く', '取り込む', '閉じる'].sort())
    expect(controls(render('in', sampleList))).toEqual([INSTALL_MORE, '開く', '取り込む', '閉じる'].sort())
    expect(controls(render('in', { status: 'ready', repos: [], installUrl: 'https://github.com/apps/a/installations/new' }))).toEqual(
      ['GitHub で、この道具を入れる', '開く', '取り込む', '閉じる'].sort(),
    )
  })

  it('リポジトリを選ぶと、ブランチが選べて、最初は既定のブランチが選ばれている', () => {
    const html = render('in', sampleList, 1, {
      branches: { status: 'ready', value: { defaultBranch: 'main', branches: ['dev', 'main'] } },
      branch: 'main',
    })
    expect(html).toMatch(/<select[^>]*data-part="branch"/)
    expect(html).not.toMatch(/<select[^>]*data-part="branch"[^>]*disabled/)
    expect(html).toMatch(/<option value="main" selected="">main<\/option>/)
    expect(html).toContain('<option value="dev">dev</option>')
  })

  it('ブランチを読んでいる間と、リポジトリを選ぶ前は、ブランチを選べない', () => {
    expect(render('in', sampleList, null)).toMatch(/<select[^>]*data-part="branch"[^>]*disabled=""/)
    expect(render('in', sampleList, 1, { branches: { status: 'loading' } })).toMatch(/<select[^>]*data-part="branch"[^>]*disabled=""/)
  })

  it('ブランチを選ぶと、その中の PNG、JPEG、HTML のファイルを、いくつでも選べる。選ぶと「取り込む」を押せる', () => {
    const branches: Extra['branches'] = { status: 'ready', value: { defaultBranch: 'main', branches: ['main'] } }
    const files: Extra['files'] = { status: 'ready', value: ['img/top.png', 'index.html'] }
    const before = render('in', sampleList, 1, { branches, branch: 'main', files })
    expect(count(before, 'file')).toBe(2)
    expect(before).toContain('index.html')
    expect(before).toMatch(/<button[^>]*data-part="import"[^>]*disabled=""/)
    const after = render('in', sampleList, 1, { branches, branch: 'main', files, selectedPaths: ['img/top.png', 'index.html'] })
    expect(after.match(/<input type="checkbox"[^>]*checked=""/g)).toHaveLength(2)
    expect(after).not.toMatch(/<button[^>]*data-part="import"[^>]*disabled/)
  })

  it('取り込めるファイルが無いブランチは、文が出る。読めなかった時も、文が出る', () => {
    const branches: Extra['branches'] = { status: 'ready', value: { defaultBranch: 'main', branches: ['main'] } }
    expect(render('in', sampleList, 1, { branches, branch: 'main', files: { status: 'ready', value: [] } })).toContain(NO_FILES)
    expect(render('in', sampleList, 1, { branches, branch: 'main', files: { status: 'failed', reason: 'failed' } })).toContain('ファイルを読めませんでした')
    expect(render('in', sampleList, 1, { branches: { status: 'failed', reason: 'not_found' } })).toContain('ブランチを読めませんでした')
  })

  it('ログインしていない時は、「取り込む」を押せない', () => {
    expect(render('out')).toMatch(/<button[^>]*data-part="import"[^>]*disabled=""/)
  })
})

describe('絞り込みと、入れるリンク（Issue #161）', () => {
  const many = ['dev', 'issue-15-login', 'issue-150', 'issue-2', 'main']
  const branches: Extra['branches'] = { status: 'ready', value: { defaultBranch: 'main', branches: many } }
  const options = (html: string) => [...html.matchAll(/<option value="([^"]*)"/g)].map((match) => match[1])
  const branchCount = (html: string) => html.match(/<p[^>]*data-part="branch-count"[^>]*>([\s\S]*?)<\/p>/)?.[1].replace(/<!-- -->/g, '') ?? null

  it('打った文字を含むブランチと、既定のブランチだけが、候補に出る（AT-1）', () => {
    const html = render('in', sampleList, 1, { branches, branch: 'main', branchQuery: 'ISSUE-15' })
    expect(options(html)).toEqual(['issue-15-login', 'issue-150', 'main'])
    expect(branchCount(html)).toBe('合うブランチ: 2件')
  })

  it('合うブランチが無い時は、文が出て、選んでいたブランチは選ばれたまま（AT-2）', () => {
    const html = render('in', sampleList, 1, { branches, branch: 'dev', branchQuery: 'zzz' })
    expect(branchCount(html)).toBe(NO_BRANCH_MATCH)
    expect(options(html)).toEqual(['dev', 'main'])
    expect(html).toMatch(/<option value="dev" selected="">dev<\/option>/)
  })

  it('既定のブランチが一覧の上限の外にあっても、ほかを選んで絞り込んだ時に残る', () => {
    const outside: Extra['branches'] = { status: 'ready', value: { defaultBranch: 'trunk', branches: ['dev', 'issue-2'] } }
    expect(options(render('in', sampleList, 1, { branches: outside, branch: 'dev', branchQuery: 'issue' }))).toEqual(['trunk', 'dev', 'issue-2'])
  })

  it('何も打っていない時は、全部のブランチが出て、件数の文は出ない', () => {
    const html = render('in', sampleList, 1, { branches, branch: 'main' })
    expect(options(html)).toEqual(many)
    expect(branchCount(html)).toBe('')
  })

  it('ファイルも絞り込める。選んだファイルは隠さない。合う物が無い時は、文が出る', () => {
    const files: Extra['files'] = { status: 'ready', value: ['img/top.png', 'index.html', 'pages/login.html'] }
    const html = render('in', sampleList, 1, { branches, branch: 'main', files, fileQuery: 'login' })
    expect(count(html, 'file')).toBe(1)
    expect(html).not.toContain('index.html')
    const kept = render('in', sampleList, 1, { branches, branch: 'main', files, selectedPaths: ['img/top.png', 'index.html'], fileQuery: 'zzz' })
    expect(count(kept, 'file')).toBe(2)
    expect(kept).toContain(NO_FILE_MATCH)
  })

  it('リポジトリが一覧に出ている時も、入れるためのリンクが出る。行き先が分からない時は出ない（AT-3）', () => {
    expect(render('in', sampleList)).toMatch(/<a[^>]*href="https:\/\/github.com\/apps\/test-app\/installations\/new"[^>]*data-part="install-more"/)
    expect(count(render('in', { ...sampleList, installUrl: null } as GithubRepos), 'install-more')).toBe(0)
    expect(count(render('in', { status: 'ready', repos: [], installUrl: 'https://github.com/apps/a/installations/new' }), 'install-more')).toBe(0)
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

describe('Kotlin の出方（決まり「ファイルを選ぶ」）', () => {
  const files: GithubLoad<string[]> = { status: 'ready', value: ['/', 'android/', 'samples/Hello.kt', 'index.html'] }

  it('フォルダと .kt には印が付き、画像と HTML には付かない。いちばん上のフォルダは、リポジトリの名前で出る', () => {
    const html = render('in', sampleList, 1, { files })
    expect(count(html, 'file')).toBe(4)
    expect([...html.matchAll(/data-part="file-kind"[^>]*>([^<]*)</g)].map((match) => match[1])).toEqual(['Kotlin のプロジェクト', 'Kotlin のプロジェクト', 'Kotlin'])
    expect(html).toContain('public-app（いちばん上のフォルダ）')
  })

  it('いちばん上のフォルダは、リポジトリの名前で絞り込める', () => {
    const html = render('in', sampleList, 1, { files, fileQuery: 'public' })
    expect(count(html, 'file')).toBe(1)
    expect(html).toContain('value="/"')
  })
})

describe('画面「GitHub から選ぶ」: URL で開く', () => {
  const opened: Extra = {
    openedRepo: 'other/public',
    branches: { status: 'ready', value: { defaultBranch: 'main', branches: ['main'] } },
    branch: 'main',
    files: { status: 'ready', value: ['a.html'] },
  }

  it('ログインしていてもいなくても、URL の欄と「開く」が出る', () => {
    for (const login of ['out', 'in', 'unavailable', 'loading'] as const) {
      const html = render(login)
      for (const part of ['url', 'open-url']) expect(count(html, part), `${login} ${part}`).toBe(1)
    }
  })

  it('ログインしていなくても、開いたリポジトリのブランチとファイルが出て、選ぶと「取り込む」を押せる', () => {
    const html = render('out', { status: 'idle' }, null, { ...opened, selectedPaths: ['a.html'] })
    expect(html).toContain('other/public')
    expect(count(html, 'branch')).toBe(1)
    expect(count(html, 'file')).toBe(1)
    expect(count(html, 'repos')).toBe(0)
    expect(html).toMatch(/data-part="import"(?![^>]*disabled)/)
  })

  it('開けなかった時の文を出す', () => {
    expect(render('out', { status: 'idle' }, null, { urlMessage: CANNOT_OPEN })).toContain(CANNOT_OPEN)
    expect(openFailedMessage('closed')).toBe('そのリポジトリは、開けません')
    expect(openFailedMessage('not_logged_in')).toBe('そのリポジトリは、開けません')
    expect(openFailedMessage('rate_limited')).toBe('GitHub が混んでいます。ログインすると読めます')
    expect(NOT_GITHUB_URL).toBe('GitHub のリポジトリの URL を貼ってください')
  })
})

describe('非公開のリポジトリで Kotlin を選んだ時の文（決まり「リポジトリを選ぶ」）', () => {
  const chosen = (repoId: number, selectedPaths: string[]) =>
    render('in', sampleList, repoId, { files: { status: 'ready', value: ['android/', 'index.html', 'src/Main.kt'] }, selectedPaths })

  it('フォルダか .kt を1つ以上選んでいると、確かめの文に続けて出る', () => {
    for (const paths of [['android/'], ['src/Main.kt'], ['index.html', 'android/']]) {
      const html = chosen(2, paths)
      expect(count(html, 'private-code-note'), paths.join()).toBe(1)
      expect(html.indexOf(PRIVATE_NOTE), paths.join()).toBeLessThan(html.indexOf(PRIVATE_CODE_NOTE))
    }
  })

  it('HTML だけの時、何も選んでいない時、公開のリポジトリの時は、出ない', () => {
    expect(count(chosen(2, ['index.html']), 'private-code-note')).toBe(0)
    expect(count(chosen(2, []), 'private-code-note')).toBe(0)
    expect(count(chosen(1, ['android/', 'src/Main.kt']), 'private-code-note')).toBe(0)
  })
})

describe('非公開かどうかが分かるまで', () => {
  const importButton = (login: GithubLogin, repos: GithubRepos) =>
    render(login, repos, null, { openedRepo: 'me/secret-app', files: { status: 'ready', value: ['/'] }, selectedPaths: ['/'] }).match(/<button[^>]*data-part="import"[^>]*>/)?.[0] ?? ''

  it('ログインの確かめと、一覧の読み込みが終わるまで、「取り込む」は押せない', () => {
    expect(importButton('loading', { status: 'idle' })).toContain('disabled')
    expect(importButton('in', { status: 'loading' })).toContain('disabled')
    expect(importButton('out', { status: 'idle' })).not.toContain('disabled')
    expect(importButton('in', sampleList)).not.toContain('disabled')
  })

  it('いちばん上のフォルダ（/）でも、コードの文が出る。PNG だけの時は出ない', () => {
    const chosen = (path: string) => render('in', sampleList, 2, { files: { status: 'ready', value: [path] }, selectedPaths: [path] })
    expect(count(chosen('/'), 'private-code-note')).toBe(1)
    expect(count(chosen('shot.png'), 'private-code-note')).toBe(0)
  })
})

describe('Web のアプリのフォルダ', () => {
  const apps = ['a/', 'b/', 'c/', 'd/']

  it('「Web のアプリ」の印が付く。Kotlin のフォルダは、Kotlin のまま', () => {
    expect(choiceKind('a/', apps)).toBe('Web のアプリ')
    expect(choiceKind('android/', apps)).toBe('Kotlin のプロジェクト')
  })

  it('4つ以上は、取り込めない（AT-9）。3つまでは、ほかのファイルがいくつあってもよい', () => {
    expect(refuseImport(apps, apps)).toBe('Web のアプリは、一度に3つまで選べます')
    expect(refuseImport(['a/', 'b/', 'c/', 'x.html', 'android/'], apps)).toBe('')
  })
})

describe('Processing のスケッチのフォルダ（決まり「ファイルを選ぶ」）', () => {
  const sketches = ['sketch/']
  const chosen = (repoId: number, selectedPaths: string[]) =>
    render('in', sampleList, repoId, { files: { status: 'ready', value: ['android/', 'index.html', 'sketch/'] }, processing: sketches, selectedPaths })

  it('「Processing」の印が付く。Kotlin のフォルダは、Kotlin のまま（AT-1）', () => {
    expect(choiceKind('sketch/', [], sketches)).toBe('Processing')
    expect(choiceKind('android/', [], sketches)).toBe('Kotlin のプロジェクト')
    expect(choiceKind('index.html', [], sketches)).toBeNull()
    const html = render('in', sampleList, 1, { files: { status: 'ready', value: ['sketch/'] }, processing: sketches })
    expect(html).toContain('>Processing<')
  })

  it('非公開のリポジトリで選んでいると、「Processing のコードも、誰でも読めます」が、確かめの文に続けて出る。Kotlin の文は出ない（AT-5）', () => {
    const html = chosen(2, ['sketch/'])
    expect(count(html, 'private-processing-note')).toBe(1)
    expect(count(html, 'private-code-note')).toBe(0)
    expect(html.indexOf(PRIVATE_NOTE)).toBeLessThan(html.indexOf(PRIVATE_PROCESSING_NOTE))
    expect(PRIVATE_PROCESSING_NOTE).toBe('Processing のコードも、誰でも読めます')
  })

  it('Kotlin と一緒に選んだ時は、両方の文が出る。選んでいない時と、公開のリポジトリの時は、出ない', () => {
    const both = chosen(2, ['sketch/', 'android/'])
    expect(count(both, 'private-processing-note')).toBe(1)
    expect(count(both, 'private-code-note')).toBe(1)
    expect(count(chosen(2, ['index.html']), 'private-processing-note')).toBe(0)
    expect(count(chosen(1, ['sketch/']), 'private-processing-note')).toBe(0)
  })

  it('「取り込む」で渡す出どころには、processing の印が付く', () => {
    expect(chosenSources('me/app', 'main', ['a.html', 'sketch/', 'web/'], ['web/', 'sketch/'], ['web/'], sketches)).toEqual([
      { repo: 'me/app', branch: 'main', path: 'sketch/', processing: true },
      { repo: 'me/app', branch: 'main', path: 'web/', webApp: true },
    ])
  })
})

describe('「取り込む」で渡す出どころ', () => {
  it('一覧の順で、Web のアプリのフォルダにだけ印が付く', () => {
    expect(chosenSources('me/app', 'main', ['a.html', 'android/', 'web/'], ['web/', 'android/'], ['web/'])).toEqual([
      { repo: 'me/app', branch: 'main', path: 'android/' },
      { repo: 'me/app', branch: 'main', path: 'web/', webApp: true },
    ])
  })
})
