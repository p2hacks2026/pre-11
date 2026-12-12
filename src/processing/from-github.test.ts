import { afterEach, describe, expect, it, vi } from 'vitest'
import { githubProcessingToVersionFile, isProcessingFolder } from './from-github.ts'
import { processingFilesToVersionFile } from './to-version.ts'

// 決まり「ファイルを選ぶ」: Processing のスケッチのフォルダは、直下の .pde と、data の下の画像を集めて、版にする。
// まとめる所（to-version.ts）は、ここでは何が渡るかだけを見る。

vi.mock('./to-version.ts', () => ({
  ProcessingError: class extends Error {},
  processingFilesToVersionFile: vi.fn(async (name: string) => new File(['<html></html>'], name, { type: 'text/html' })),
}))

const source = { repo: 'me/cats', branch: 'main', path: 'sketch/', processing: true }
const text = (value: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(value)
const files = new Map<string, Uint8Array<ArrayBuffer>>([
  ['sketch.pde', text('void setup() {}')],
  ['Ball.pde', text('int x;')],
  ['data/cat.png', text('png')],
  ['Main.kt', text('fun main() {}')],
])

/** /api/github/ をまねる。kind=processing の時は、Processing が読む物だけ。そうでない時は、Kotlin が読む物だけ */
function fakeApi(contents: Map<string, Uint8Array<ArrayBuffer>>) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const parsed = new URL(url, 'https://example.test')
    calls.push(`${parsed.pathname}${parsed.search}`)
    const paths = [...contents.keys()]
    if (parsed.pathname === '/api/github/folder') {
      const wanted = parsed.searchParams.get('kind') === 'processing' ? (path: string) => /^[^/]+\.pde$|^data\//.test(path) : (path: string) => /\.kt$|\.png$/.test(path)
      return Response.json({ files: paths.filter(wanted).map((path) => ({ path, sha: path, size: contents.get(path)?.length })) })
    }
    return new Response(contents.get(parsed.searchParams.get('sha') ?? '') ?? null)
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.mocked(processingFilesToVersionFile).mockClear()
})

describe('GitHub の Processing を版にする', () => {
  it('kind=processing で一覧を読み、.pde と data の画像の中身を、フォルダからの場所で渡す。版の名前は、フォルダの名前', async () => {
    const calls = fakeApi(files)
    const html = await githubProcessingToVersionFile(source)
    expect(html.name).toBe('sketch')
    expect(calls[0]).toContain('kind=processing')
    const [name, passed] = vi.mocked(processingFilesToVersionFile).mock.calls[0]
    expect(name).toBe('sketch')
    expect(passed.map((file) => file.path)).toEqual(['sketch.pde', 'Ball.pde', 'data/cat.png'])
    expect(new TextDecoder().decode(passed[0].bytes)).toBe('void setup() {}')
  })

  it('いちばん上のフォルダの版の名前は、リポジトリの名前', async () => {
    fakeApi(files)
    await githubProcessingToVersionFile({ ...source, path: '/' })
    expect(vi.mocked(processingFilesToVersionFile).mock.calls[0][0]).toBe('cats')
  })

  it('読めない時は、GithubError のまま投げる（not_found）', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ error: 'not_found' }, { status: 404 }))
    // ログインしていない道（端末から直に読む）も、読めないので、元の理由で断る
    await expect(githubProcessingToVersionFile(source)).rejects.toBeDefined()
    expect(processingFilesToVersionFile).not.toHaveBeenCalled()
  })
})

describe('フォルダの種類を、今の中身で見分ける（「最新を取り込む」）', () => {
  it('直下に .pde があって、.kt が無ければ、Processing', async () => {
    fakeApi(new Map([...files].filter(([path]) => path !== 'Main.kt')))
    await expect(isProcessingFolder({ repo: 'me/cats', branch: 'main', path: 'sketch/' })).resolves.toBe(true)
  })

  it('.kt があれば、.pde があっても Kotlin', async () => {
    fakeApi(files)
    await expect(isProcessingFolder({ repo: 'me/cats', branch: 'main', path: 'sketch/' })).resolves.toBe(false)
  })

  it('どちらも無ければ、Processing ではない', async () => {
    fakeApi(new Map([['data/cat.png', text('png')]]))
    await expect(isProcessingFolder({ repo: 'me/cats', branch: 'main', path: 'sketch/' })).resolves.toBe(false)
  })
})
