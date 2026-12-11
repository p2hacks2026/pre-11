import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App.tsx'
import { afterFailed, githubChoiceOf, githubPlaceholder, messages } from '../pages/new-place.ts'
import { GithubError, fetchGithubBranches, fetchGithubFile, fetchGithubFiles } from './github.ts'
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
    expect(await fetchGithubFiles('me/app', 'feature/top')).toEqual(['index.html'])
    expect(urls).toEqual(['/api/github/branches?repo=me%2Fapp', '/api/github/files?repo=me%2Fapp&branch=feature%2Ftop'])
  })

  it('断られた時は、理由を持ったエラーを投げる', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'not_logged_in' }, { status: 401 }))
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
