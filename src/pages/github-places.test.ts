import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_FILE_BYTES } from '../../shared/files.ts'
import { GithubError } from '../api/github.ts'
import { kotlinMessages } from '../kotlin/to-version.ts'
import { ImportError, PartialError, createGithubPlaces, readGithubScreens } from './github-places.ts'
import { firstPlaceOf } from './new-place.ts'

// Processing のまとめる所（to-version.ts）は、ここでは、渡る物と、断り方だけを見る
vi.mock('../processing/to-version.ts', () => {
  class ProcessingError extends Error {}
  return {
    ProcessingError,
    processingFilesToVersionFile: async (name: string, files: { path: string }[]) => {
      if (files.some((file) => file.path === 'bad.pde')) throw new ProcessingError('この Processing は、動かせませんでした（P3D は、動かせません）')
      return new File(['<p>sketch</p>'], name, { type: 'text/html' })
    },
  }
})

// 決まり「場の作り方」の、GitHub からいくつも選んだ時。

const source = (path: string) => ({ repo: 'me/app', branch: 'main', path })
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const from = 'abcdefghij012345'
const signal = new AbortController().signal

type Created = { name: string; from: string | null; discord: string | null; width: string | null; path: string }

/** 偽物の Worker。files は、GitHub のファイルの中身（文字の時は、断る理由）。failAt の番目に作る場は、断る */
function stubWorker(files: Record<string, Uint8Array<ArrayBuffer> | string>, failAt = -1) {
  const created: Created[] = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'https://example.test')
    // Worker で見つからない時は、GitHub に直に読み直す。非公開のリポジトリは 404
    if (url.hostname !== 'example.test') return Response.json({}, { status: 404 })
    if (url.pathname === '/api/github/file') {
      const found = files[url.searchParams.get('path') ?? '']
      if (found === undefined) return Response.json({ error: 'not_found' }, { status: 404 })
      return typeof found === 'string' ? Response.json({ error: found }, { status: 400 }) : new Response(found)
    }
    if (created.length === failAt) {
      failAt = -1
      return Response.json({ error: 'github_changed' }, { status: 409 })
    }
    const headers = new Headers(init?.headers)
    created.push({
      name: decodeURIComponent(headers.get('X-File-Name') ?? ''),
      from: headers.get('X-From-Place'),
      discord: headers.get('X-Discord-Webhook'),
      width: headers.get('X-Html-Width'),
      path: decodeURIComponent(headers.get('X-Github-Path') ?? ''),
    })
    return Response.json({ placeId: `place00000000000${created.length}`.slice(-16) }, { status: 201 })
  })
  return created
}

const html = new TextEncoder().encode('<p>a</p>')
const discord = 'https://discord.com/api/webhooks/1/abc'
const options = { name: '作る人', htmlWidth: 'pc' as const, discord, from: null, signal }

afterEach(() => vi.unstubAllGlobals())

describe('いくつも選んで、場を作る', () => {
  it('渡した順に作り、2つ目からは1つ目につなぐ。知らせ先は1つ目だけ。1つ目の場を返す', async () => {
    const created = stubWorker({ 'a.html': html, 'img/b.png': PNG, 'c.html': html })
    const screens = await readGithubScreens([source('a.html'), source('img/b.png'), source('c.html')], signal)
    const first = await createGithubPlaces(screens, options)
    expect(created.map((one) => one.name)).toEqual(['a.html', 'b.png', 'c.html'])
    expect(created.map((one) => one.from)).toEqual([null, first, first])
    expect(created.map((one) => one.discord !== null)).toEqual([true, false, false])
    expect(created.map((one) => one.width)).toEqual(['pc', null, 'pc'])
    expect(created.map((one) => one.path)).toEqual(['a.html', 'img/b.png', 'c.html'])
  })

  it('「＋」から来た時は、全部を元の場につなぐ', async () => {
    const created = stubWorker({ 'a.html': html, 'b.html': html })
    await createGithubPlaces(await readGithubScreens([source('a.html'), source('b.html')], signal), { ...options, from })
    expect(created.map((one) => one.from)).toEqual([from, from])
    expect(created.map((one) => one.discord)).toEqual([null, null])
  })

  it('Kotlin の画面は、選んだ幅が PC でも、スマホの幅', async () => {
    const created = stubWorker({})
    const screen = (path: string, kotlin: boolean) => ({ source: source(path), file: new File([html], path, { type: 'text/html' }), kotlin })
    await createGithubPlaces([screen('a.html', false), screen('b.html', true)], options)
    expect(created.map((one) => one.width)).toEqual(['pc', 'phone'])
  })

  it('1つでも大きすぎる・無い・画像でない・空の時は、「ファイルの名前: 理由」。場は作らない', async () => {
    const big = new Uint8Array(MAX_FILE_BYTES + 1)
    const created = stubWorker({ 'a.html': html, 'pages/big.html': big, 'huge.html': 'too_large', 'fake.png': html, 'empty.html': new Uint8Array() })
    const message = async (path: string) => {
      const error = await readGithubScreens([source('a.html'), source(path)], signal).catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(ImportError)
      return (error as Error).message
    }
    expect(await message('pages/big.html')).toBe('big.html: ファイルが大きすぎます')
    expect(await message('huge.html')).toBe('huge.html: ファイルが大きすぎます')
    expect(await message('gone.html')).toBe('gone.html: ファイルが見つかりません')
    expect(await message('fake.png')).toBe('fake.png: 画像か HTML か Kotlin か Processing を選んでください')
    expect(await message('empty.html')).toBe('empty.html: 場を作れませんでした')
    expect(created).toEqual([])
  })

  it('Kotlin のフォルダがまとめられない時は、「フォルダの名前: Kotlin の文」。場は作らない', async () => {
    const created = stubWorker({ 'a.html': html })
    const fetchFile = globalThis.fetch
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith('/api/github/folder') ? Response.json({ files: [] }) : fetchFile(input, init),
    )
    const error = await readGithubScreens([source('a.html'), source('apps/counter/')], signal).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ImportError)
    expect((error as Error).message).toBe(`counter: ${kotlinMessages.noSource}`)
    expect(created).toEqual([])
  })

  it('1つだけの時と、ログインが切れた時は、ファイルの名前を付けない', async () => {
    stubWorker({ 'a.html': html, 'b.html': 'not_logged_in' })
    await expect(readGithubScreens([source('gone.html')], signal)).rejects.toThrow(new GithubError('not_found'))
    await expect(readGithubScreens([source('a.html'), source('b.html')], signal)).rejects.toThrow(new GithubError('not_logged_in'))
  })

  it('GitHub が混んでいる時は、読む時も、1つ目を作る時も、ファイルの名前を付けない', async () => {
    stubWorker({ 'a.html': html, 'b.html': 'github_busy' })
    await expect(readGithubScreens([source('a.html'), source('b.html')], signal)).rejects.toThrow(new GithubError('github_busy'))

    stubWorker({ 'a.html': html, 'c.html': html })
    const screens = await readGithubScreens([source('a.html'), source('c.html')], signal)
    vi.stubGlobal('fetch', async () => Response.json({ error: 'github_busy' }, { status: 429 }))
    const error = await createGithubPlaces(screens, options).catch((caught: unknown) => caught)
    expect(error).not.toBeInstanceOf(ImportError)
    expect(error).toMatchObject({ reason: 'github_busy' })
  })

  it('途中で作れなかった時は、残りと、つなぐ先を持って知らせる', async () => {
    const created = stubWorker({ 'a.html': html, 'b.html': html, 'c.html': html }, 1)
    const screens = await readGithubScreens([source('a.html'), source('b.html'), source('c.html')], signal)
    const error = await createGithubPlaces(screens, options).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(PartialError)
    const partial = error as PartialError
    expect(partial.message).toBe('b.html: GitHub の側でファイルが変わりました。もう一度、場を作ってください')
    expect(partial.rest.map((one) => one.path)).toEqual(['b.html', 'c.html'])
    expect(created).toHaveLength(1)
    expect(partial.joinTo).toMatch(/1$/)
    expect(partial.first).toBe(partial.joinTo)
  })

  it('「＋」の途中で作れなかった時は、元の場につなぎ、1つ目のファイルの場も持つ', async () => {
    stubWorker({ 'a.html': html, 'b.html': html }, 1)
    const screens = await readGithubScreens([source('a.html'), source('b.html')], signal)
    const error = (await createGithubPlaces(screens, { ...options, from }).catch((caught: unknown) => caught)) as PartialError
    expect(error.joinTo).toBe(from)
    expect(error.first).not.toBe(from)
  })

  it('いくつもの1つ目で作れなかった時も、ファイルの名前が付く（場はできていない）', async () => {
    const created = stubWorker({ 'a.html': html, 'b.html': html }, 0)
    const screens = await readGithubScreens([source('a.html'), source('b.html')], signal)
    const error = await createGithubPlaces(screens, options).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ImportError)
    expect((error as Error).message).toMatch(/^a\.html: /)
    expect(created).toEqual([])
  })
})

describe('途中で失敗した後の、1つ目のファイルの場', () => {
  it('行き先の state から読む（読み直しても残る）。無い時と、形が違う時は null', () => {
    expect(firstPlaceOf({ first: from })).toBe(from)
    expect(firstPlaceOf({ first: '../x' })).toBeNull()
    expect(firstPlaceOf({})).toBeNull()
    expect(firstPlaceOf(null)).toBeNull()
  })
})

describe('Web のアプリのフォルダ（決まり「Web のアプリの組み立て」）', () => {
  const web = { repo: 'me/app', branch: 'main', path: 'web/', webApp: true }
  const page = { repo: 'me/app', branch: 'main', path: 'a.html' }

  /** 組み立ては、すぐ done か、断る形で返す。ほかは、今までの代わりの Worker */
  function stubBuild(reply: () => Response) {
    const created = stubWorker({ 'a.html': new TextEncoder().encode('<p>a</p>') })
    const worker = globalThis.fetch
    const urls: string[] = []
    const places: Headers[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      urls.push(url)
      if (url === '/api/places') places.push(new Headers(init?.headers))
      if (url === '/api/builds') return reply()
      if (url === '/api/builds/b1/file') return new Response('<p>built</p>')
      return worker(input, init)
    })
    return { created, urls, places }
  }
  const done = () => Response.json({ buildId: 'b1', status: 'done', commit: 'c' })

  it('組み立ててから、ほかのファイルを読み、組み立ての番号を付けて場を作る（AT-2・AT-5）', async () => {
    const { urls, places } = stubBuild(done)
    const onBuilt = vi.fn()
    const screens = await readGithubScreens([page, web], new AbortController().signal, onBuilt)
    expect(onBuilt).toHaveBeenCalledTimes(1)
    expect(urls.indexOf('/api/builds')).toBeLessThan(urls.findIndex((url) => url.startsWith('/api/github/file')))
    expect(screens.map((screen) => [screen.file.name, screen.build, screen.kotlin])).toEqual([
      ['a.html', undefined, false],
      ['web', 'b1', false],
    ])
    await createGithubPlaces(screens, { name: '作る人', htmlWidth: 'pc', discord: '', from: null, signal: new AbortController().signal })
    expect(places.map((headers) => headers.get('X-Github-Build'))).toEqual([null, 'b1'])
    expect(places[1].get('X-Github-Path')).toBe(encodeURIComponent('web/'))
    expect(places[1].get('X-File-Name')).toBe('web')
  })

  it('組み立てられない時は、1つだけでも「名前: 」の後に文が出て、場は1つもできない（AT-4）', async () => {
    const { created } = stubBuild(() => Response.json({ error: 'build_busy' }, { status: 429 }))
    await expect(readGithubScreens([web], new AbortController().signal)).rejects.toThrow(
      new ImportError('web: 組み立てが混んでいます。しばらくしてから、もう一度押してください'),
    )
    await expect(readGithubScreens([page, web], new AbortController().signal)).rejects.toBeInstanceOf(ImportError)
    expect(created).toEqual([])
  })
})

describe('Processing のスケッチのフォルダ（決まり「Processing の取り込み」）', () => {
  /** /api/github/folder と blob をまねる。dirs は、フォルダごとの、直下の .pde の名前 */
  function stubSketches(dirs: Record<string, string[]>) {
    const created: { width: string | null; processing: string | null; kind: string | null }[] = []
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'https://example.test')
      if (url.hostname !== 'example.test') return Response.json({}, { status: 404 })
      if (url.pathname === '/api/github/folder') {
        const names = dirs[url.searchParams.get('path') ?? ''] ?? []
        created.push({ width: null, processing: null, kind: url.searchParams.get('kind') })
        return Response.json({ files: names.map((path) => ({ path, sha: path, size: 3 })) })
      }
      if (url.pathname === '/api/github/blob') return new Response('abc')
      const headers = new Headers(init?.headers)
      created.push({ width: headers.get('X-Html-Width'), processing: headers.get('X-Github-Processing'), kind: null })
      return Response.json({ placeId: 'abcdefghij012345' }, { status: 201 })
    })
    return created
  }
  const sketch = (path: string) => ({ ...source(path), processing: true })

  it('今の中身を読んで HTML 1つにまとめ、出る幅は選んだ物。出どころに processing の印を付けて送る', async () => {
    const calls = stubSketches({ 'sketch/': ['sketch.pde'] })
    const screens = await readGithubScreens([sketch('sketch/')], signal)
    expect(screens[0]).toMatchObject({ kotlin: false, file: { name: 'sketch', type: 'text/html' } })
    await createGithubPlaces(screens, options)
    expect(calls[0].kind).toBe('processing')
    expect(calls.at(-1)).toEqual({ width: 'pc', processing: '1', kind: null })
  })

  it('動かせない時は、1つだけなら、その断りのまま。いくつも選んだ時は、「◯◯: 」を頭に付けて、場は作らない', async () => {
    const created = stubSketches({ 'bad/': ['bad.pde'], 'ok/': ['ok.pde'] })
    await expect(readGithubScreens([sketch('bad/')], signal)).rejects.toThrow('P3D は、動かせません')
    await expect(readGithubScreens([sketch('ok/'), sketch('bad/')], signal)).rejects.toMatchObject({
      constructor: ImportError,
      message: 'bad: この Processing は、動かせませんでした（P3D は、動かせません）',
    })
    expect(created.some((one) => one.processing !== null)).toBe(false)
  })
})
