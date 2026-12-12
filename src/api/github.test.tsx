import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { afterFailed, githubChoiceOf, githubPlaceholder, messages } from '../pages/new-place.ts'
import { GithubError, fetchGithubBranches, fetchGithubFile, fetchGithubFiles, fetchGithubBlob, fetchGithubFolder } from './github.ts'
import { createPlace } from './places.ts'

// 決まり「ファイルを選ぶ」の、画面の側（Worker を呼ぶ所と、新しく始める画面に戻った時）。通信は、fetch のまね。

const source = { repo: 'me/app', branch: 'feature/top', path: 'pages/画面.html' }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('GitHub のブランチとファイルを読む', () => {
  it('ブランチとファイルの場所を、Worker に、? の後ろに入れて聞く', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      return url.startsWith('/api/github/branches')
        ? Response.json({ defaultBranch: 'main', branches: ['main', 'feature/top'] })
        : Response.json({ files: ['index.html'], truncated: false })
    })
    expect(await fetchGithubBranches('me/app')).toEqual({ defaultBranch: 'main', branches: ['main', 'feature/top'] })
    expect(await fetchGithubFiles('me/app', 'feature/top')).toEqual({ files: ['index.html'], webApps: [], processing: [] })
    expect(urls).toEqual(['/api/github/branches?repo=me%2Fapp', '/api/github/files?repo=me%2Fapp&branch=feature%2Ftop'])
  })

  it('断られて、公開のリポジトリでもない時は、理由を持ったエラーを投げる', async () => {
    // GitHub に直に読むと、非公開のリポジトリは 404
    vi.stubGlobal('fetch', async (url: string) => (url.startsWith('/api/') ? Response.json({ error: 'not_logged_in' }, { status: 401 }) : Response.json({}, { status: 404 })))
    await expect(fetchGithubBranches('me/app')).rejects.toMatchObject({ reason: 'not_logged_in' })
  })
})

describe('GitHub のファイルの中身を読む（fetchGithubFile）', () => {
  it('中身を、端末のファイルと同じ形にする。名前は場所のいちばん後ろ、種類は場所の終わりから', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      return new Response('<p>a</p>')
    })
    const file = await fetchGithubFile(source)
    expect(file.name).toBe('画面.html')
    expect(file.type).toBe('text/html')
    expect(await file.text()).toBe('<p>a</p>')
    expect(urls).toEqual([`/api/github/file?repo=me%2Fapp&branch=feature%2Ftop&path=${encodeURIComponent('pages/画面.html')}`])
  })

  it('無い時は、not_found のエラー', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'not_found' }, { status: 404 }))
    const error = await fetchGithubFile(source).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(GithubError)
    expect((error as GithubError).reason).toBe('not_found')
  })
})

describe('GitHub から取り込んだファイルで、場を作る（createPlace）', () => {
  it('出どころを、X-Github-Repo・Branch・Path で添える', async () => {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      calls.push(init ?? {})
      return Response.json({ placeId: 'abc' }, { status: 201 })
    })
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'top.png', { type: 'image/png' })
    await createPlace(file, '作る人', undefined, 'phone', '', { repo: 'me/app', branch: 'feature/top', path: 'img/top.png' })
    const headers = new Headers(calls[0].headers)
    expect(headers.get('X-Github-Repo')).toBe(encodeURIComponent('me/app'))
    expect(headers.get('X-Github-Branch')).toBe(encodeURIComponent('feature/top'))
    expect(headers.get('X-Github-Path')).toBe(encodeURIComponent('img/top.png'))
  })

  it('Processing のスケッチのフォルダの時だけ、X-Github-Processing を添える', async () => {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      calls.push(init ?? {})
      return Response.json({ placeId: 'abc' }, { status: 201 })
    })
    const html = new File(['<!doctype html>'], 'sketch', { type: 'text/html' })
    await createPlace(html, '作る人', undefined, 'pc', '', { repo: 'me/app', branch: 'main', path: 'sketch/', processing: true })
    await createPlace(html, '作る人', undefined, 'pc', '', { repo: 'me/app', branch: 'main', path: 'app/' })
    expect(new Headers(calls[0].headers).get('X-Github-Processing')).toBe('1')
    expect(new Headers(calls[1].headers).has('X-Github-Processing')).toBe(false)
  })

  it('端末のファイルの時は、出どころを添えない', async () => {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      calls.push(init ?? {})
      return Response.json({ placeId: 'abc' }, { status: 201 })
    })
    await createPlace(new File([new Uint8Array([1])], 'top.png', { type: 'image/png' }), '作る人')
    expect(new Headers(calls[0].headers).has('X-Github-Repo')).toBe(false)
  })
})

describe('新しく始める画面に、GitHub から選んだファイルを持って戻る', () => {
  it('行き先の state から、出どころを読む。形が違う物がある時は、何も選んでいない', () => {
    expect(githubChoiceOf({ github: [source] })).toEqual([source])
    expect(githubChoiceOf({ github: [source, { ...source, path: '../x.html' }] })).toEqual([])
    expect(githubChoiceOf({ github: [{ ...source, path: 'manual.pdf' }] })).toEqual([])
    expect(githubChoiceOf({ github: source })).toEqual([])
    expect(githubChoiceOf(null)).toEqual([])
  })

  const renderNew = (github: unknown) =>
    renderToString(
      <StaticRouter location={{ pathname: '/new', state: { github } }}>
        <App />
      </StaticRouter>,
    )

  it('選んだファイルの名前が出ている', () => {
    expect(renderNew([source])).toMatch(/<dd[^>]*data-part="chosen-name"[^>]*>画面.html<\/dd>/)
  })

  it('いくつも選んだ時は、全部の名前が、選んだ順に出る', () => {
    const html = renderNew([source, { ...source, path: 'img/top.png' }, { ...source, path: 'b.html' }])
    const names = html.match(/<dd[^>]*data-part="chosen-name"[^>]*>([\s\S]*?)<\/dd>/)?.[1] ?? ''
    expect([...names.matchAll(/<li>([^<]*)<\/li>/g)].map((match) => match[1])).toEqual(['画面.html', 'top.png', 'b.html'])
  })

  it('中身を読む前の形は、種類と名前だけ（「場を作る」で、名前と知らせ先を先に確かめる）', () => {
    expect(githubPlaceholder(source)).toEqual({ size: 0, type: 'text/html', name: '画面.html' })
  })

  it('ログインが切れた時と、ファイルが無い時と、GitHub の側で変わった時の文', () => {
    expect(afterFailed('not_logged_in').message).toBe(messages.githubLogin)
    expect(afterFailed('not_found').message).toBe(messages.githubNotFound)
    expect(afterFailed('github_changed').message).toBe(messages.githubChanged)
  })
})

describe('ログインしていない時は、公開のリポジトリを GitHub から直に読む', () => {
  const commit = 'a'.repeat(40)
  const tree = 'b'.repeat(40)
  /** Worker は「ログインしていない」。GitHub は、公開のリポジトリ me/app を返す */
  function stubPublic() {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      if (url.startsWith('/api/')) return Response.json({ error: 'not_logged_in' }, { status: 401 })
      const path = new URL(url).pathname
      if (path === '/repos/me/app') return Response.json({ default_branch: 'main', private: false })
      if (path === '/repos/me/app/branches') return Response.json([{ name: 'main' }])
      if (path === '/repos/me/app/commits') return Response.json([{ sha: commit, commit: { tree: { sha: tree } } }])
      if (path === `/repos/me/app/git/trees/${tree}`) {
        const blob = (name: string) => ({ path: name, type: 'blob', mode: '100644', sha: tree, size: 3 })
        const entries = [blob('a.html'), blob('note.txt'), blob('app/build.gradle'), blob('app/src/Main.kt'), blob('sketch/sketch.pde'), blob('sketch/data/cat.png'), { path: 'app', type: 'tree', mode: '040000', sha: tree }, { path: 'sketch', type: 'tree', mode: '040000', sha: tree }]
        return Response.json({ tree: entries, truncated: false })
      }
      if (url.startsWith(`https://raw.githubusercontent.com/me/app/${commit}/`)) return new Response('abc')
      return Response.json({}, { status: 404 })
    })
    return urls
  }
  const at = { repo: 'me/app', branch: 'main', path: 'a.html' }

  it('ブランチ、一覧（Kotlin のフォルダも）、中身を読む', async () => {
    stubPublic()
    expect(await fetchGithubBranches('me/app')).toEqual({ defaultBranch: 'main', branches: ['main'] })
    expect(await fetchGithubFiles('me/app', 'main')).toEqual({ files: ['a.html', 'app/', 'sketch/', 'sketch/data/cat.png'], webApps: [], processing: ['sketch/'] })
    expect(await (await fetchGithubFile(at)).text()).toBe('abc')
  })

  it('1回の取り込みの中では、いくつ読んでも、ブランチの問い合わせは1回', async () => {
    const urls = stubPublic()
    const reads = new Map()
    await fetchGithubFile(at, undefined, reads)
    await fetchGithubFile({ ...at, path: 'b.html' }, undefined, reads)
    await fetchGithubFolder({ ...at, path: 'app/' }, undefined, reads)
    await fetchGithubFolder({ ...at, path: 'app/' }, undefined, reads)
    expect(urls.filter((url) => url.includes('/commits'))).toHaveLength(1)
    expect(urls.filter((url) => url.includes('/git/trees/'))).toHaveLength(1)
    // 次に取り込む時は、読み直す
    await fetchGithubFile(at, undefined, new Map())
    expect(urls.filter((url) => url.includes('/commits'))).toHaveLength(2)
  })

  it('回数を超えた時、ログインしていない人は rate_limited、ログインしている人は github_busy', async () => {
    const limited = (error: string, status: number) =>
      vi.stubGlobal('fetch', async (url: string) => (url.startsWith('/api/') ? Response.json({ error }, { status }) : Response.json({}, { status: 429 })))
    limited('not_logged_in', 401)
    await expect(fetchGithubBranches('me/app')).rejects.toMatchObject({ reason: 'rate_limited' })
    limited('not_found', 404)
    await expect(fetchGithubBranches('me/app')).rejects.toMatchObject({ reason: 'github_busy' })
    await expect(fetchGithubFile(at, undefined, new Map())).rejects.toMatchObject({ reason: 'github_busy' })
    await expect(fetchGithubFolder({ ...at, path: 'app/' }, undefined, new Map())).rejects.toMatchObject({ reason: 'github_busy' })
  })

  it('覚えたコミットは、別のブランチや別のリポジトリには使わない', async () => {
    const urls = stubPublic()
    const reads = new Map()
    await fetchGithubFile(at, undefined, reads)
    await fetchGithubFile({ ...at, branch: 'dev' }, undefined, reads)
    await expect(fetchGithubFile({ ...at, repo: 'me/other' }, undefined, reads)).rejects.toBeInstanceOf(Error)
    expect(urls.filter((url) => url.includes('/commits'))).toHaveLength(3)
  })

  it('Processing のフォルダの中身は、直下の .pde と data の画像だけを、raw から読む', async () => {
    const urls = stubPublic()
    const list = await fetchGithubFolder({ ...at, path: 'sketch/' }, undefined, undefined, 'processing')
    expect(list.map((file) => file.path)).toEqual(['sketch.pde', 'data/cat.png'])
    await fetchGithubBlob('me/app', list[0])
    expect(urls.at(-1)).toBe(`https://raw.githubusercontent.com/me/app/${commit}/sketch/sketch.pde`)
  })

  it('Kotlin のフォルダの中身は、コミットと場所で raw から読む（API の回数を使わない）', async () => {
    const urls = stubPublic()
    const list = await fetchGithubFolder({ ...at, path: 'app/' })
    expect(list.map((file) => file.path)).toEqual(['src/Main.kt'])
    await fetchGithubBlob('me/app', list[0])
    expect(urls.at(-1)).toBe(`https://raw.githubusercontent.com/me/app/${commit}/app/src/Main.kt`)
  })
})

describe('Processing のスケッチのフォルダ（決まり「ファイルを選ぶ」）', () => {
  it('Worker の返事の processing を、そのまま渡す。無い時は []', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ files: ['sketch/'], webApps: [], processing: ['sketch/'], truncated: false }))
    expect(await fetchGithubFiles('me/app', 'main')).toEqual({ files: ['sketch/'], webApps: [], processing: ['sketch/'] })
    vi.stubGlobal('fetch', async () => Response.json({ files: ['a.html'] }))
    expect((await fetchGithubFiles('me/app', 'main')).processing).toEqual([])
  })

  it('フォルダの一覧は、種類が processing の時だけ、kind=processing を付けて聞く', async () => {
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      return Response.json({ files: [] })
    })
    await fetchGithubFolder({ repo: 'me/app', branch: 'main', path: 'sketch/' })
    await fetchGithubFolder({ repo: 'me/app', branch: 'main', path: 'sketch/' }, undefined, undefined, 'processing')
    expect(urls[0]).not.toContain('kind=')
    expect(urls[1]).toContain('&kind=processing')
  })
})

describe('Web のアプリのフォルダ（決まり「Web のアプリの組み立て」）', () => {
  it('Worker の返事の webApps を、そのまま渡す', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ files: ['web/'], webApps: ['web/'], truncated: false }))
    expect(await fetchGithubFiles('me/app', 'main')).toEqual({ files: ['web/'], webApps: ['web/'], processing: [] })
  })
})
