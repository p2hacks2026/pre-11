import { afterEach, describe, expect, it, vi } from 'vitest'
import { githubKotlinToVersionFile } from './from-github.ts'
import { readProject } from './project.ts'
import { myAppZip } from './testdata/my-app.ts'
import { kotlinToVersionFile } from './to-version.ts'
import { listZip } from './zip.ts'

// 決まり「ファイルを選ぶ」: Kotlin のプロジェクトのフォルダは、zip を選んだ時と同じに集めて、版にする。
// 材料は、試験用の zip の中身を、リポジトリの app というフォルダの中に置いた形。

const ok = async () => ({ ok: true }) as const
const source = { repo: 'me/cats', branch: 'main', path: 'app/' }

/** 試験用の zip の中身（いちばん上のフォルダは外す） */
async function projectFiles(): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  const entries = listZip(await myAppZip())
  return new Map(await Promise.all(entries.map(async (entry) => [entry.name.slice(entry.name.indexOf('/') + 1), await entry.read(1_000_000)] as const)))
}

/** /api/github/ をまねる。files は、フォルダの中身 */
function fakeApi(files: Map<string, Uint8Array<ArrayBuffer>>, failing?: string) {
  const paths = [...files.keys()].reverse()
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const parsed = new URL(url, 'https://example.test')
    calls.push(parsed.pathname)
    if (parsed.pathname === '/api/github/folder') {
      return Response.json({ files: paths.map((path, index) => ({ path, sha: String(index), size: files.get(path)?.length })) })
    }
    const path = parsed.pathname === '/api/github/blob' ? paths[Number(parsed.searchParams.get('sha'))] : parsed.searchParams.get('path')
    if (path === failing) return Response.json({ error: 'not_found' }, { status: 404 })
    return new Response(files.get(path ?? '') ?? null)
  })
  return calls
}

const dataOf = async (html: File) => JSON.parse(/<script type="application\/json" id="kdata">(.*?)<\/script>/s.exec(await html.text())?.[1] ?? '')

afterEach(() => vi.unstubAllGlobals())

describe('GitHub の Kotlin を版にする', () => {
  it('フォルダ: zip を選んだ時と同じ中身を集め、版の名前はフォルダの名前', async () => {
    const files = await projectFiles()
    const zipped = await readProject('MyApp.zip', await myAppZip())
    fakeApi(files)
    const html = await githubKotlinToVersionFile(source, { check: ok })
    expect(html.name).toBe('app')
    expect(html.type).toBe('text/html')
    expect(await dataOf(html)).toEqual(JSON.parse(JSON.stringify(zipped)))
  })

  it('同じ中身は、いつも同じ HTML になる（「最新を取り込む」で比べるため）', async () => {
    const files = await projectFiles()
    fakeApi(files)
    const first = await (await githubKotlinToVersionFile(source, { check: ok })).text()
    fakeApi(new Map([...files].reverse()))
    expect(await (await githubKotlinToVersionFile(source, { check: ok })).text()).toBe(first)
  })

  it('いちばん上のフォルダの版の名前は、リポジトリの名前', async () => {
    fakeApi(new Map([['A.kt', new TextEncoder().encode('fun App() {}')]]))
    expect((await githubKotlinToVersionFile({ ...source, path: '/' }, { check: ok })).name).toBe('cats')
  })

  it('.kt のファイル1つ: 端末の .kt を選んだ時と同じ', async () => {
    const code = new TextEncoder().encode('fun App() {}')
    const calls = fakeApi(new Map([['one/Hello.kt', code]]))
    const html = await githubKotlinToVersionFile({ ...source, path: 'one/Hello.kt' }, { check: ok })
    expect(await html.text()).toBe(await (await kotlinToVersionFile(new File([code], 'Hello.kt'), { check: ok })).text())
    expect(calls).toEqual(['/api/github/file'])
  })

  it('動かせない時は、同じ文（AT-3）。.kt が無い時と、読めないファイルがある時は、版にしない', async () => {
    const check = async () => ({ ok: false, reason: 'error', detail: 'A.kt の 1 行目' }) as const
    fakeApi(new Map([['A.kt', new TextEncoder().encode('fun')]]))
    await expect(githubKotlinToVersionFile(source, { check })).rejects.toThrow('この Kotlin は、動かせませんでした（A.kt の 1 行目）')
    fakeApi(new Map([['res/drawable/a.png', new Uint8Array([1])]]))
    await expect(githubKotlinToVersionFile(source, { check: ok })).rejects.toThrow('Kotlin のファイル（.kt）が、見つかりません')
    fakeApi(new Map([['A.kt', new Uint8Array([1])]]), 'A.kt')
    await expect(githubKotlinToVersionFile(source, { check: ok })).rejects.toMatchObject({ reason: 'not_found' })
  })
})
