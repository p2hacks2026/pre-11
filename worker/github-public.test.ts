import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkPublicSource } from './github-public.ts'

const COMMIT = 'c'.repeat(40)
const source = { repo: 'o/n', branch: 'a/b', path: '画面/a.html' }

function packet(line: string): string {
  const length = new TextEncoder().encode(line).length + 4
  return `${length.toString(16).padStart(4, '0')}${line}`
}

/** git の入口が返す一覧の代わり */
const REFS = [
  packet('# service=git-upload-pack\n'),
  '0000',
  packet(`${'1'.repeat(40)} HEAD\0multi_ack symref=HEAD:refs/heads/main\n`),
  packet(`${'2'.repeat(40)} refs/heads/a\n`),
  packet(`${COMMIT} refs/heads/a/b\n`),
  '0000',
].join('')

/** 少しずつ流す（1回で全部が届かない時） */
function slowly(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text)
  let at = 0
  return new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) return controller.close()
      controller.enqueue(bytes.slice(at, (at += 7)))
    },
  })
}

/** GitHub の代わり。files は、コミット COMMIT の中のファイル（% で書いた場所） */
function stubGithub(files: Record<string, string>, refs: () => Response = () => new Response(slowly(REFS))) {
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url)
    if (url.startsWith('https://github.com/o/n.git/info/refs')) return refs()
    const body = files[url.replace(`https://raw.githubusercontent.com/o/n/${COMMIT}/`, '')]
    return body === undefined ? new Response('404', { status: 404 }) : new Response(body)
  })
  return calls
}

const gitSha = (text: string) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex')
const encoded = '%E7%94%BB%E9%9D%A2/a.html'

afterEach(() => vi.unstubAllGlobals())

describe('公開のリポジトリの出どころを確かめる', () => {
  it('ブランチの今のコミットの中身を読んで、印を返す', async () => {
    const calls = stubGithub({ [encoded]: '<p>ok</p>' })
    await expect(checkPublicSource(source, 'file', 9)).resolves.toEqual({ sha: gitSha('<p>ok</p>') })
    expect(calls.at(-1)).toBe(`https://raw.githubusercontent.com/o/n/${COMMIT}/${encoded}`)
  })

  it('大きさが違う時は changed', async () => {
    stubGithub({ [encoded]: '<p>ok</p>' })
    await expect(checkPublicSource(source, 'file', 8)).resolves.toBe('changed')
    await expect(checkPublicSource(source, 'file', 10)).resolves.toBe('changed')
  })

  it('公開でない時は closed。ブランチかファイルが無い時は not_found', async () => {
    stubGithub({}, () => new Response('no', { status: 401 }))
    await expect(checkPublicSource(source, 'file', 1)).resolves.toBe('closed')
    stubGithub({})
    await expect(checkPublicSource(source, 'file', 1)).resolves.toBe('not_found')
    await expect(checkPublicSource({ ...source, branch: 'gone' }, 'file', 1)).resolves.toBe('not_found')
  })

  it('GitHub が読ませない時は busy', async () => {
    stubGithub({}, () => new Response('slow down', { status: 429 }))
    await expect(checkPublicSource(source, 'file', 1)).resolves.toBe('busy')
  })

  it('Kotlin のフォルダは、直下に Gradle のファイルがあるかを見る', async () => {
    stubGithub({ 'app/build.gradle': 'plugins {}', 'settings.gradle.kts': '' })
    await expect(checkPublicSource({ ...source, path: 'app/' }, 'folder', 100)).resolves.toEqual({ sha: '' })
    await expect(checkPublicSource({ ...source, path: '/' }, 'folder', 100)).resolves.toEqual({ sha: '' })
    await expect(checkPublicSource({ ...source, path: 'lib/' }, 'folder', 100)).resolves.toBe('not_found')
  })

  it('.kt のファイルは、あるかだけを見る', async () => {
    stubGithub({ 'Main.kt': 'fun main() {}' })
    await expect(checkPublicSource({ ...source, path: 'Main.kt' }, 'kotlin-file', 999)).resolves.toEqual({ sha: '' })
  })
})
