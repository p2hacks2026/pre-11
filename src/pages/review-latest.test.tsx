import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type Place, type Version, addVersion } from '../api/places.ts'
import { ReviewView } from './ReviewPage.tsx'
import { afterImportFailed, latestSource, messages } from './review-latest.ts'

// 決まり「最新を取り込む」の、画面の側。

afterEach(() => vi.unstubAllGlobals())

const version = (number: number, extra: Partial<Version> = {}): Version => ({
  number,
  kind: 'image',
  fileName: `画面${number}.png`,
  fileUrl: `/api/places/abc123/versions/${number}/file`,
  createdAt: '2026-12-10T00:00:00.000Z',
  createdBy: '作る人',
  ...extra,
})
const first = { repo: 'me/app', branch: 'main', path: 'old.html' }
const second = { repo: 'me/app', branch: 'main', path: 'pages/index.html' }

describe('取り込む元', () => {
  it('いちばん新しい「GitHub から取り込んだ版」の出どころ。端末のファイルの版が後にあっても、それを飛ばす', () => {
    expect(latestSource([version(1, { github: first }), version(2, { github: second }), version(3)])).toEqual(second)
  })

  it('GitHub から取り込んだ版が無い場は null', () => {
    expect(latestSource([version(1), version(2)])).toBeNull()
    expect(latestSource([])).toBeNull()
  })
})

describe('取り込めなかった時', () => {
  it('変わっていない時は「変わっていません」、無い時は「ファイルが見つかりません」（AT-2・AT-6）', () => {
    expect(afterImportFailed('unchanged')).toEqual({ message: '変わっていません', login: false })
    expect(afterImportFailed('not_found')).toEqual({ message: 'ファイルが見つかりません', login: false })
  })

  it('GitHub でログインしていない時は、「GitHub でログイン」ボタンを出す（AT-5）', () => {
    expect(afterImportFailed('not_logged_in')).toEqual({ message: messages.login, login: true })
  })

  it('ほかの時の文', () => {
    expect(afterImportFailed('too_large').message).toBe(messages.tooLarge)
    expect(afterImportFailed('github_changed').message).toBe(messages.changed)
    expect(afterImportFailed('failed').message).toBe(messages.failed)
  })
})

describe('「最新を取り込む」ボタン', () => {
  const render = (versions: Version[]) => {
    const place: Place = { id: 'abc123', createdAt: '2026-12-10T00:00:00.000Z', createdBy: '作る人', versions, notices: [] }
    return renderToString(
      <StaticRouter location="/review/abc123">
        <ReviewView placeId="abc123" place={place} loading={false} />
      </StaticRouter>,
    )
  }

  it('GitHub から取り込んだ版がある場には出る。「GitHub でログイン」は、押す前は出ない', () => {
    const shown = render([version(1, { github: second }), version(2)])
    expect(shown).toContain('data-part="import-latest"')
    expect(shown).not.toContain('data-part="import-login"')
  })

  it('端末のファイルだけで作った場には出ない（AT-4）', () => {
    expect(render([version(1), version(2)])).not.toContain('data-part="import-latest"')
  })
})

describe('最新を送る（addVersion に出どころを添える）', () => {
  it('「直した画面を足す」と同じ受け口に、出どころのヘッダーを添えて送る', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return Response.json({ number: 3 }, { status: 201 })
    })
    const file = new File(['png'], 'index.png', { type: 'image/png' })
    expect(await addVersion('abc123', file, '直す人', 'phone', { repo: 'me/app', branch: 'feature/top', path: 'pages/画面.png' })).toBe(3)
    expect(calls[0].url).toBe('/api/places/abc123/versions')
    const headers = new Headers(calls[0].init.headers)
    expect(headers.get('X-Github-Repo')).toBe(encodeURIComponent('me/app'))
    expect(headers.get('X-Github-Branch')).toBe(encodeURIComponent('feature/top'))
    expect(headers.get('X-Github-Path')).toBe(encodeURIComponent('pages/画面.png'))
  })

  it('出どころを渡さない時（直した画面を足す）は、出どころのヘッダーを付けない', async () => {
    const calls: RequestInit[] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      calls.push(init)
      return Response.json({ number: 2 }, { status: 201 })
    })
    await addVersion('abc123', new File(['png'], 'a.png', { type: 'image/png' }), '直す人', 'phone')
    expect(new Headers(calls[0].headers).has('X-Github-Repo')).toBe(false)
  })
})
